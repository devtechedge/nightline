import {
  DifficultyLevel,
  PoliceRoadblockState,
  PoliceState,
  PoliceSystemState,
  PoliceUnitState,
  VehiclePhysicsState,
} from '@/lib/game/types';
import { ROAD_GRID_LINES, WORLD_HALF_SIZE } from '@/lib/data/districts';
import type { ColliderAABB } from '@/lib/game/physics';

const STATE_CALLOUTS: Record<PoliceState, string> = {
  patrol: 'Sector clear. Units on routine patrol.',
  suspicion: 'Unit spotted speeding vehicle. Slow down or break line of sight.',
  investigation: 'Dispatch checking last known heading.',
  pursuit: 'Active pursuit initiated! All units converge.',
  intercept: 'Interceptor formation closing in. Evade!',
  search: 'Visual lost. Units sweeping district grid.',
  lost: 'No visual contact. Stay out of sight.',
  cooldown: 'Cooldown active. Maintain distance to clear heat.',
};

/** Deterministic hash-based pseudo-random value in [0, 1). */
function deterministicUnitRandom(seed: number): number {
  let t = (seed + 0x6d2b79f5) | 0;
  t = Math.imul(t ^ (t >>> 15), t | 1);
  t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
}

/** Exact 2D segment vs AABB slab intersection test. */
export function segmentIntersectsAABB(
  ax: number,
  az: number,
  bx: number,
  bz: number,
  box: ColliderAABB,
): boolean {
  const dx = bx - ax;
  const dz = bz - az;
  let tmin = 0;
  let tmax = 1;

  if (Math.abs(dx) < 1e-6) {
    if (ax < box.minX || ax > box.maxX) return false;
  } else {
    const inv = 1 / dx;
    let t1 = (box.minX - ax) * inv;
    let t2 = (box.maxX - ax) * inv;
    if (t1 > t2) {
      const tmp = t1;
      t1 = t2;
      t2 = tmp;
    }
    tmin = Math.max(tmin, t1);
    tmax = Math.min(tmax, t2);
    if (tmin > tmax) return false;
  }

  if (Math.abs(dz) < 1e-6) {
    if (az < box.minZ || az > box.maxZ) return false;
  } else {
    const inv = 1 / dz;
    let t1 = (box.minZ - az) * inv;
    let t2 = (box.maxZ - az) * inv;
    if (t1 > t2) {
      const tmp = t1;
      t1 = t2;
      t2 = tmp;
    }
    tmin = Math.max(tmin, t1);
    tmax = Math.min(tmax, t2);
    if (tmin > tmax) return false;
  }

  return tmax >= tmin && tmax >= 0 && tmin <= 1;
}

/** Checks unobstructed 2D line of sight between two points against building AABBs. */
export function hasLineOfSight(
  ax: number,
  az: number,
  bx: number,
  bz: number,
  colliders?: readonly ColliderAABB[],
): boolean {
  if (!colliders || colliders.length === 0) return true;
  for (let i = 0; i < colliders.length; i++) {
    const box = colliders[i];
    // Ignore short curbs/bollards/props — only tall structures occlude sightlines
    if (box.height !== undefined && box.height < 4.5) continue;
    if (segmentIntersectsAABB(ax, az, bx, bz, box)) return false;
  }
  return true;
}

/** Oriented bounding box check aligned to a spike strip's heading. */
export function isPointInsideSpikeStripOBB(
  px: number,
  pz: number,
  sx: number,
  sz: number,
  heading: number,
  width: number,
  halfLength = 1.65,
): boolean {
  const dx = px - sx;
  const dz = pz - sz;
  // Local forward axis matches vehicle convention: (-sin(h), -cos(h))
  const fwdX = -Math.sin(heading);
  const fwdZ = -Math.cos(heading);
  const rightX = Math.cos(heading);
  const rightZ = -Math.sin(heading);
  const along = Math.abs(dx * fwdX + dz * fwdZ);
  const across = Math.abs(dx * rightX + dz * rightZ);
  return along <= halfLength && across <= width * 0.5;
}

function isPointInsideBuilding(x: number, z: number, pad: number, colliders?: readonly ColliderAABB[]): boolean {
  if (!colliders) return false;
  for (let i = 0; i < colliders.length; i++) {
    const b = colliders[i];
    if (x >= b.minX - pad && x <= b.maxX + pad && z >= b.minZ - pad && z <= b.maxZ + pad) return true;
  }
  return false;
}

export interface RoadGridRouteOptions {
  /** World coordinates (e.g. collapsed pursuit breakers) that add high traversal cost. */
  avoidedPoints?: readonly { x: number; z: number; radius?: number }[];
  /** Optional target heading for flanking/intercept routing ahead of target. */
  targetHeading?: number;
  /** When true, prefers approaching from an intercept node ahead of target heading. */
  isFlanker?: boolean;
}

function nearestGridIndex(val: number): number {
  let best = 0;
  let bestD = Math.abs(val - ROAD_GRID_LINES[0]);
  for (let i = 1; i < ROAD_GRID_LINES.length; i++) {
    const d = Math.abs(val - ROAD_GRID_LINES[i]);
    if (d < bestD) {
      bestD = d;
      best = i;
    }
  }
  return best;
}

/**
 * Weighted A* router over the 5×5 `ROAD_GRID_LINES` intersection graph.
 * Penalizes edges passing near avoided hazards (e.g. collapsed Pursuit Breakers)
 * and lets flankers bias toward intercept intersections ahead of player heading.
 */
export function pickNextRoadGridWaypoint(
  ax: number,
  az: number,
  bx: number,
  bz: number,
  opts?: RoadGridRouteOptions,
): { x: number; z: number } {
  const startIx = nearestGridIndex(ax);
  const startIz = nearestGridIndex(az);
  const nearAX = ROAD_GRID_LINES[startIx];
  const nearAZ = ROAD_GRID_LINES[startIz];

  const distToLineX = Math.abs(ax - nearAX);
  const distToLineZ = Math.abs(az - nearAZ);
  // First snap onto the closest road line before traversing graph edges
  if (Math.min(distToLineX, distToLineZ) > 12) {
    return distToLineX <= distToLineZ ? { x: nearAX, z: az } : { x: ax, z: nearAZ };
  }

  let goalX = bx;
  let goalZ = bz;
  if (opts?.isFlanker && opts.targetHeading !== undefined) {
    const fwdX = -Math.sin(opts.targetHeading);
    const fwdZ = -Math.cos(opts.targetHeading);
    goalX = Math.max(-WORLD_HALF_SIZE + 40, Math.min(WORLD_HALF_SIZE - 40, bx + fwdX * 180));
    goalZ = Math.max(-WORLD_HALF_SIZE + 40, Math.min(WORLD_HALF_SIZE - 40, bz + fwdZ * 180));
  }

  const goalIx = nearestGridIndex(goalX);
  const goalIz = nearestGridIndex(goalZ);

  if (startIx === goalIx && startIz === goalIz) {
    return { x: bx, z: bz };
  }

  const N = ROAD_GRID_LINES.length;
  const nodeKey = (ix: number, iz: number) => ix * N + iz;
  const startK = nodeKey(startIx, startIz);
  const goalK = nodeKey(goalIx, goalIz);

  const gScore = new Float32Array(N * N);
  const fScore = new Float32Array(N * N);
  const cameFrom = new Int16Array(N * N);
  const closed = new Uint8Array(N * N);
  gScore.fill(Infinity);
  fScore.fill(Infinity);
  cameFrom.fill(-1);

  const heuristic = (ix: number, iz: number) =>
    Math.abs(ROAD_GRID_LINES[ix] - ROAD_GRID_LINES[goalIx]) +
    Math.abs(ROAD_GRID_LINES[iz] - ROAD_GRID_LINES[goalIz]);

  gScore[startK] = 0;
  fScore[startK] = heuristic(startIx, startIz);
  const open: number[] = [startK];
  const avoided = opts?.avoidedPoints ?? [];
  const dirs = [
    [1, 0],
    [-1, 0],
    [0, 1],
    [0, -1],
  ];

  const edgePenalty = (x1: number, z1: number, x2: number, z2: number): number => {
    if (avoided.length === 0) return 0;
    const midX = (x1 + x2) * 0.5;
    const midZ = (z1 + z2) * 0.5;
    let pen = 0;
    for (let i = 0; i < avoided.length; i++) {
      const av = avoided[i];
      const rad = av.radius ?? 45;
      const dMid = Math.hypot(midX - av.x, midZ - av.z);
      const dEnd = Math.hypot(x2 - av.x, z2 - av.z);
      if (dMid < rad || dEnd < rad) {
        pen += 520;
      }
    }
    return pen;
  };

  while (open.length > 0) {
    let bestPos = 0;
    for (let i = 1; i < open.length; i++) {
      if (fScore[open[i]] < fScore[open[bestPos]]) bestPos = i;
    }
    const current = open.splice(bestPos, 1)[0];
    if (current === goalK) break;
    if (closed[current]) continue;
    closed[current] = 1;

    const cix = Math.floor(current / N);
    const ciz = current % N;
    const cx = ROAD_GRID_LINES[cix];
    const cz = ROAD_GRID_LINES[ciz];

    for (const [dx, dz] of dirs) {
      const nix = cix + dx;
      const niz = ciz + dz;
      if (nix < 0 || nix >= N || niz < 0 || niz >= N) continue;
      const nk = nodeKey(nix, niz);
      if (closed[nk]) continue;
      const nx = ROAD_GRID_LINES[nix];
      const nz = ROAD_GRID_LINES[niz];
      const stepCost = Math.abs(nx - cx) + Math.abs(nz - cz) + edgePenalty(cx, cz, nx, nz);
      const tentativeG = gScore[current] + stepCost;
      if (tentativeG < gScore[nk]) {
        cameFrom[nk] = current;
        gScore[nk] = tentativeG;
        fScore[nk] = tentativeG + heuristic(nix, niz);
        if (!open.includes(nk)) open.push(nk);
      }
    }
  }

  // Walk back from goal to the first hop after start
  let step = goalK;
  if (cameFrom[step] === -1) {
    return { x: ROAD_GRID_LINES[goalIx], z: ROAD_GRID_LINES[goalIz] };
  }
  while (cameFrom[step] !== -1 && cameFrom[step] !== startK) {
    step = cameFrom[step];
  }
  return { x: ROAD_GRID_LINES[Math.floor(step / N)], z: ROAD_GRID_LINES[step % N] };
}

export function createInitialPoliceSystem(): PoliceSystemState {
  return {
    heatLevel: 0,
    heatPoints: 0,
    overallState: 'patrol',
    activeUnits: 0,
    cooldownProgress: 0,
    bustedProgress: 0,
    escapeProbability: 100,
    rewardMultiplier: 1.0,
    pursuitTimer: 0,
    pursuitBonusCash: 0,
    breakerBonusCash: 0,
    nextUnitId: 1,
    suspicionTimer: 0,
    roadblockActive: false,
    lastCallout: STATE_CALLOUTS.patrol,
    units: [],
    escapesCount: 0,
    bustsCount: 0,
    chopperActive: false,
    chopperX: 0,
    chopperZ: 0,
    chopperHeading: 0,
    spikeStrips: [],
    roadblocks: [],
  };
}

/**
 * Triggers a Pursuit Breaker structure collapse, disabling nearby police units
 * and preserving breaker bonus cash separately from time-based bonus cash.
 */
export function triggerPursuitBreaker(
  police: PoliceSystemState,
  x: number,
  z: number,
  blastRadius = 28,
): number {
  let disabledCount = 0;
  for (const unit of police.units) {
    const d = Math.hypot(unit.x - x, unit.z - z);
    if (d <= blastRadius && (unit.disabledTimer ?? 0) <= 0) {
      unit.disabledTimer = 14;
      unit.vx = 0;
      unit.vz = 0;
      unit.speedKmh = 0;
      unit.state = 'lost';
      disabledCount += 1;
    }
  }
  if (disabledCount > 0) {
    const bonus = disabledCount * 1500;
    police.breakerBonusCash = (police.breakerBonusCash ?? 0) + bonus;
    police.pursuitBonusCash =
      Math.round(police.pursuitTimer * (45 + police.heatLevel * 35)) + police.breakerBonusCash;
    police.cooldownProgress = Math.min(0.95, police.cooldownProgress + 0.25);
    police.lastCallout = `Pursuit Breaker! ${disabledCount} unit${disabledCount > 1 ? 's' : ''} disabled (+$${bonus.toLocaleString()}).`;
  }
  return disabledCount;
}

export function addHeat(police: PoliceSystemState, amount: number): void {
  police.heatPoints = Math.max(0, Math.min(500, police.heatPoints + amount));
  const nextHeat = Math.min(5, Math.floor(police.heatPoints / 85));
  if (nextHeat > police.heatLevel) {
    police.heatLevel = nextHeat;
    police.suspicionTimer = 0;
    if (
      police.overallState === 'patrol' ||
      police.overallState === 'cooldown' ||
      police.overallState === 'suspicion'
    ) {
      police.overallState = 'pursuit';
      police.lastCallout = `Heat Level ${nextHeat} escalated! ${STATE_CALLOUTS.pursuit}`;
    }
  }
  police.rewardMultiplier = Number((1 + police.heatLevel * 0.65).toFixed(2));
}

function desiredUnitCount(heatLevel: number): number {
  if (heatLevel <= 0) return 1;
  if (heatLevel === 1) return 1;
  if (heatLevel === 2) return 2;
  if (heatLevel === 3) return 3;
  if (heatLevel === 4) return 4;
  return 5;
}

function pickArchetype(index: number, heatLevel: number): PoliceUnitState['archetype'] {
  if (heatLevel >= 4 && index % 2 === 1) return 'phantom';
  if (heatLevel >= 3 && index % 3 === 2) return 'enforcer';
  return 'interceptor';
}

export function spawnPoliceUnitNear(
  id: string,
  playerX: number,
  playerZ: number,
  archetype: PoliceUnitState['archetype'],
  angleOffset: number,
  playerHeading = 0,
  colliders?: readonly ColliderAABB[],
  rng: () => number = () => deterministicUnitRandom(id.length * 131 + angleOffset * 97),
): PoliceUnitState {
  const fwdX = -Math.sin(playerHeading);
  const fwdZ = -Math.cos(playerHeading);

  // Pick nearest road-grid intersection outside direct forward sightline (or fallback around player)
  let bestX = Math.max(-WORLD_HALF_SIZE + 40, Math.min(WORLD_HALF_SIZE - 40, playerX + Math.cos(angleOffset) * 125));
  let bestZ = Math.max(-WORLD_HALF_SIZE + 40, Math.min(WORLD_HALF_SIZE - 40, playerZ + Math.sin(angleOffset) * 125));
  let bestScore = Infinity;

  for (const gx of ROAD_GRID_LINES) {
    for (const gz of ROAD_GRID_LINES) {
      const dx = gx - playerX;
      const dz = gz - playerZ;
      const d = Math.hypot(dx, dz);
      if (d < 90 || d > 280) continue;
      if (isPointInsideBuilding(gx, gz, 3.0, colliders)) continue;
      const dotFwd = (dx * fwdX + dz * fwdZ) / Math.max(1, d);
      // Prefer flanking / rear intersections instead of popping in directly ahead
      const score = Math.abs(d - 145) + (dotFwd > 0.65 ? 90 : 0) + Math.abs(Math.atan2(dz, dx) - angleOffset) * 10;
      if (score < bestScore) {
        bestScore = score;
        bestX = gx;
        bestZ = gz;
      }
    }
  }

  return {
    id,
    archetype,
    x: bestX,
    z: bestZ,
    vx: 0,
    vz: 0,
    heading: Math.atan2(-(playerX - bestX), -(playerZ - bestZ)),
    speedKmh: 0,
    state: 'patrol',
    losTimer: 0,
    ramCooldown: 0,
    pitCooldown: 0,
    sirenPhase: rng() * Math.PI * 2,
  };
}

export interface PoliceStepResult {
  busted: boolean;
  escaped: boolean;
  rammed: boolean;
  ramImpact: number;
  escapeBonusCash: number;
  spikeHit: boolean;
  spikeWarning: boolean;
  roadblockSmashed?: boolean;
  roadblockBonusCash?: number;
}

export function stepPoliceSystem(
  police: PoliceSystemState,
  player: VehiclePhysicsState,
  dt: number,
  difficulty: DifficultyLevel,
  inActiveEvent: boolean,
  inCover = false,
  colliders?: readonly ColliderAABB[],
  rng?: () => number,
  avoidedPoints?: readonly { x: number; z: number; radius?: number }[],
): PoliceStepResult {
  let busted = false;
  let escaped = false;
  let rammed = false;
  let ramImpact = 0;
  let escapeBonusCash = 0;
  let spikeHit = false;
  let spikeWarning = false;
  let roadblockSmashed = false;
  let roadblockBonusCash = 0;

  const prng = rng ?? (() => deterministicUnitRandom((police.nextUnitId ?? 1) * 31 + Math.floor(police.pursuitTimer * 100)));

  // Ambient speeding / reckless drifting raises suspicion before escalating to pursuit
  if (police.heatLevel === 0 && !inActiveEvent) {
    const reckless = player.speedKmh > 175 || (player.isDrifting && player.speedKmh > 70);
    if (player.speedKmh > 215) {
      addHeat(police, dt * 11);
    } else if (reckless) {
      police.suspicionTimer = Math.min(8, (police.suspicionTimer ?? 0) + dt);
      addHeat(police, dt * 4.5);
    } else {
      police.suspicionTimer = Math.max(0, (police.suspicionTimer ?? 0) - dt * 1.4);
    }
  } else if (player.speedKmh > 165 && police.heatLevel > 0) {
    police.heatPoints = Math.min(500, police.heatPoints + dt * 3.5);
  }

  // Ensure appropriate unit count with monotonic collision-free IDs
  const targetUnits = desiredUnitCount(police.heatLevel);
  while (police.units.length < targetUnits) {
    const idx = police.units.length;
    const seq = police.nextUnitId ?? 1;
    police.nextUnitId = seq + 1;
    police.units.push(
      spawnPoliceUnitNear(
        `vpd-${seq}`,
        player.x,
        player.z,
        pickArchetype(idx, police.heatLevel),
        idx * 1.45 + 0.4,
        player.heading,
        colliders,
        prng,
      ),
    );
  }
  while (police.units.length > targetUnits && police.heatLevel === 0) {
    police.units.pop();
  }

  const diffScale = difficulty === 'apex' ? 1.16 : difficulty === 'rookie' ? 0.84 : 1.0;
  let anyCloseVisual = false;
  let anyVeryClose = false;
  let closestDist = Infinity;

  const isChasing = police.heatLevel >= 1;
  police.activeUnits = isChasing ? police.units.length : 0;
  police.roadblockActive =
    police.heatLevel >= 3 && (police.overallState === 'pursuit' || police.overallState === 'intercept');

  for (let i = 0; i < police.units.length; i++) {
    const unit = police.units[i];
    if ((unit.disabledTimer ?? 0) > 0) {
      unit.disabledTimer = Math.max(0, (unit.disabledTimer ?? 0) - dt);
      unit.speedKmh = 0;
      unit.vx *= 0.9;
      unit.vz *= 0.9;
      continue;
    }
    unit.sirenPhase += dt * (isChasing ? 12 : 4);
    unit.ramCooldown = Math.max(0, unit.ramCooldown - dt);
    unit.pitCooldown = Math.max(0, (unit.pitCooldown ?? 0) - dt);

    const dx = player.x - unit.x;
    const dz = player.z - unit.z;
    const dist = Math.hypot(dx, dz);
    closestDist = Math.min(closestDist, dist);

    const clearSight = dist < 115 && hasLineOfSight(unit.x, unit.z, player.x, player.z, colliders);

    // Tactical target offset so units flank instead of conga-lining
    const flankSide = i % 2 === 0 ? 1 : -1;
    const leadSec = unit.archetype === 'phantom' ? 0.65 : unit.archetype === 'interceptor' ? 0.4 : 0.15;
    let targetX = player.x + player.vx * leadSec;
    let targetZ = player.z + player.vz * leadSec;

    if (!isChasing) {
      if ((police.suspicionTimer ?? 0) > 0.4 && dist < 140) {
        unit.state = 'suspicion';
      } else {
        // Routine patrol loop near grid avenues
        const patrolAngle = unit.sirenPhase * 0.04 + i * 2.1;
        targetX = Math.cos(patrolAngle) * 240;
        targetZ = Math.sin(patrolAngle) * 240;
        unit.state = 'patrol';
      }
    } else if (clearSight) {
      anyCloseVisual = true;
      unit.losTimer = 0;
      if (dist < 18) anyVeryClose = true;
      if (police.heatLevel >= 3 && i === 1) {
        // Lead pincer interceptor shoots ahead of player vector to box the avenue
        const pFwdX = -Math.sin(player.heading);
        const pFwdZ = -Math.cos(player.heading);
        const interceptLead = Math.min(44, Math.max(20, dist * 0.52));
        targetX = player.x + pFwdX * interceptLead;
        targetZ = player.z + pFwdZ * interceptLead;
        unit.state = 'intercept';
      } else if (police.heatLevel >= 3 && i > 0) {
        const pRightX = Math.cos(player.heading);
        const pRightZ = -Math.sin(player.heading);
        targetX += pRightX * flankSide * (dist < 32 ? 3.5 : 8);
        targetZ += pRightZ * flankSide * (dist < 32 ? 3.5 : 8);
        unit.state = 'intercept';
      } else {
        unit.state = 'pursuit';
      }
    } else {
      unit.losTimer += dt;
      unit.state = unit.losTimer < 4 ? 'investigation' : 'search';
      // Route via weighted A* road-grid intersections when sightline is occluded
      const wp = pickNextRoadGridWaypoint(unit.x, unit.z, player.x, player.z, {
        avoidedPoints,
        targetHeading: player.heading,
        isFlanker: police.heatLevel >= 3 && i % 2 === 1,
      });
      targetX = wp.x;
      targetZ = wp.z;
    }

    // Boid-style unit-to-unit lateral separation so cruisers never stack
    let sepX = 0;
    let sepZ = 0;
    for (let j = 0; j < police.units.length; j++) {
      if (i === j) continue;
      const other = police.units[j];
      const sdx = unit.x - other.x;
      const sdz = unit.z - other.z;
      const sDist = Math.hypot(sdx, sdz);
      if (sDist > 0.01 && sDist < 10.5) {
        const push = (10.5 - sDist) / 10.5;
        sepX += (sdx / sDist) * push * 14;
        sepZ += (sdz / sDist) * push * 14;
      }
    }

    const archTopKmh =
      unit.archetype === 'phantom' ? 305 : unit.archetype === 'enforcer' ? 235 : 268;
    const desiredSpeedMs = isChasing
      ? Math.min((archTopKmh / 3.6) * diffScale, ((130 + police.heatLevel * 28) / 3.6) * diffScale)
      : 16;

    const toTargetX = targetX - unit.x + sepX;
    const toTargetZ = targetZ - unit.z + sepZ;
    const toDist = Math.max(0.01, Math.hypot(toTargetX, toTargetZ));
    let dirX = toTargetX / toDist;
    let dirZ = toTargetZ / toDist;

    // Local forward obstacle avoidance check against building colliders
    if (colliders && colliders.length > 0) {
      const lookX = unit.x + dirX * 14;
      const lookZ = unit.z + dirZ * 14;
      if (isPointInsideBuilding(lookX, lookZ, 2.2, colliders)) {
        const leftX = -dirZ;
        const leftZ = dirX;
        const leftBlocked = isPointInsideBuilding(unit.x + leftX * 12, unit.z + leftZ * 12, 2.0, colliders);
        if (leftBlocked) {
          dirX = dirZ;
          dirZ = -toTargetX / toDist;
        } else {
          dirX = leftX;
          dirZ = leftZ;
        }
      }
    }

    const targetHeading = Math.atan2(-dirX, -dirZ);
    let deltaAngle = targetHeading - unit.heading;
    while (deltaAngle > Math.PI) deltaAngle -= Math.PI * 2;
    while (deltaAngle < -Math.PI) deltaAngle += Math.PI * 2;
    unit.heading += Math.max(-2.6 * dt, Math.min(2.6 * dt, deltaAngle * 3.4 * dt));

    const fwdX = -Math.sin(unit.heading);
    const fwdZ = -Math.cos(unit.heading);
    const accel = isChasing ? 24 * diffScale : 10;
    unit.vx += (fwdX * desiredSpeedMs - unit.vx) * Math.min(1, dt * (accel / Math.max(10, desiredSpeedMs)));
    unit.vz += (fwdZ * desiredSpeedMs - unit.vz) * Math.min(1, dt * (accel / Math.max(10, desiredSpeedMs)));
    const nextX = unit.x + unit.vx * dt;
    const nextZ = unit.z + unit.vz * dt;

    // Push unit cleanly outside buildings if corner clipping occurs
    if (colliders && isPointInsideBuilding(nextX, nextZ, 1.4, colliders)) {
      if (!isPointInsideBuilding(nextX, unit.z, 1.4, colliders)) {
        unit.x = nextX;
        unit.vz *= -0.3;
      } else if (!isPointInsideBuilding(unit.x, nextZ, 1.4, colliders)) {
        unit.z = nextZ;
        unit.vx *= -0.3;
      } else {
        unit.vx *= -0.4;
        unit.vz *= -0.4;
      }
    } else {
      unit.x = nextX;
      unit.z = nextZ;
    }
    unit.speedKmh = Math.hypot(unit.vx, unit.vz) * 3.6;

    // Physical ram collision with player
    if (isChasing && dist < 3.6 && unit.ramCooldown <= 0) {
      const nx = (player.x - unit.x) / Math.max(0.1, dist);
      const nz = (player.z - unit.z) / Math.max(0.1, dist);
      const pushForce = unit.archetype === 'enforcer' ? 14 : 9.5;
      player.vx += nx * pushForce;
      player.vz += nz * pushForce;
      player.x += nx * (3.6 - dist);
      player.z += nz * (3.6 - dist);
      player.damage = Math.min(1, player.damage + (unit.archetype === 'enforcer' ? 0.06 : 0.035));
      if (police.heatLevel >= 2 && (unit.pitCooldown ?? 0) <= 0 && player.speedKmh > 70) {
        player.spinTorque = Math.max(-2.2, Math.min(2.2, (player.spinTorque ?? 0) + (i % 2 === 0 ? 1.4 : -1.4)));
        unit.pitCooldown = 4.2;
      }
      unit.vx *= 0.45;
      unit.vz *= 0.45;
      unit.ramCooldown = 1.6;
      rammed = true;
      ramImpact = pushForce;
      addHeat(police, 8);
    }
  }

  // Overhead Pursuit Chopper at Heat 4+
  if (police.heatLevel >= 4 && (police.overallState === 'pursuit' || police.overallState === 'intercept')) {
    police.chopperActive = true;
    const prevAngle = Math.atan2((police.chopperZ ?? player.z) - player.z, (police.chopperX ?? player.x) - player.x);
    const orbitRate = inCover ? 0.3 : 0.52;
    const orbitRadius = inCover ? 48 : 28;
    const orbitAngle = prevAngle + dt * orbitRate;
    const targetCx = player.x + Math.cos(orbitAngle) * orbitRadius;
    const targetCz = player.z + Math.sin(orbitAngle) * orbitRadius;
    const followGain = inCover ? 0.9 : 2.5;
    police.chopperX = (police.chopperX ?? targetCx) + (targetCx - (police.chopperX ?? targetCx)) * Math.min(1, dt * followGain);
    police.chopperZ = (police.chopperZ ?? targetCz) + (targetCz - (police.chopperZ ?? targetCz)) * Math.min(1, dt * followGain);
    police.chopperHeading = orbitAngle + Math.PI / 2;
  } else {
    police.chopperActive = false;
  }

  // Spike strips deployed ahead of player at Heat 3+
  const strips = (police.spikeStrips ??= []);
  if (police.heatLevel >= 3 && strips.length < 2 && police.pursuitTimer > 8 && player.speedKmh > 90) {
    const last = strips[strips.length - 1];
    if (!last || Math.hypot(last.x - player.x, last.z - player.z) > 160) {
      const fwdX = -Math.sin(player.heading);
      const fwdZ = -Math.cos(player.heading);
      const seq = police.nextUnitId ?? 1;
      police.nextUnitId = seq + 1;
      strips.push({
        id: `spike-${seq}`,
        x: player.x + fwdX * 135,
        z: player.z + fwdZ * 135,
        heading: player.heading,
        width: 11,
        active: true,
        triggered: false,
        ttl: 22,
      });
      police.lastCallout = 'Dispatch: Spike strip deployed ahead! Watch the shoulder.';
    }
  }
  for (let i = strips.length - 1; i >= 0; i--) {
    const st = strips[i];
    st.ttl -= dt;
    const d = Math.hypot(player.x - st.x, player.z - st.z);
    if (d < 55 && st.active && !st.triggered) spikeWarning = true;
    if (
      st.active &&
      !st.triggered &&
      isPointInsideSpikeStripOBB(player.x, player.z, st.x, st.z, st.heading, st.width)
    ) {
      st.triggered = true;
      st.active = false;
      player.tirePunctureTimer = 6.5;
      player.spinTorque = (player.spinTorque ?? 0) + (prng() > 0.5 ? 1.15 : -1.15);
      spikeHit = true;
      police.lastCallout = 'Tire punctured by spike strip! Limping until seal engages.';
    }
    if (st.ttl <= 0 || d > 260) {
      strips.splice(i, 1);
    }
  }

  // Physical Heat 3+ roadblocks with angled cruiser pairs & smashable center gap
  const blocks: PoliceRoadblockState[] = (police.roadblocks ??= []);
  if (police.roadblockActive && blocks.length < 1 && police.pursuitTimer > 6 && player.speedKmh > 65) {
    const fwdX = -Math.sin(player.heading);
    const fwdZ = -Math.cos(player.heading);
    const seq = police.nextUnitId ?? 1;
    police.nextUnitId = seq + 1;
    // Snap roadblock cleanly onto an upcoming avenue intersection ahead of player
    const projX = player.x + fwdX * 155;
    const projZ = player.z + fwdZ * 155;
    const snappedX = Math.abs(fwdX) > Math.abs(fwdZ) ? projX : ROAD_GRID_LINES[nearestGridIndex(player.x)];
    const snappedZ = Math.abs(fwdZ) >= Math.abs(fwdX) ? projZ : ROAD_GRID_LINES[nearestGridIndex(player.z)];
    blocks.push({
      id: `rb-${seq}`,
      x: Math.max(-WORLD_HALF_SIZE + 40, Math.min(WORLD_HALF_SIZE - 40, snappedX)),
      z: Math.max(-WORLD_HALF_SIZE + 40, Math.min(WORLD_HALF_SIZE - 40, snappedZ)),
      heading: Math.abs(fwdX) > Math.abs(fwdZ) ? (fwdX > 0 ? -Math.PI / 2 : Math.PI / 2) : (fwdZ > 0 ? Math.PI : 0),
      width: 21,
      gapOffset: prng() > 0.5 ? 2.4 : -2.4,
      gapWidth: 6.2,
      smashed: false,
      active: true,
    });
    police.lastCallout = 'Dispatch: Roadblock ahead! Aim for the wooden barricade gap.';
  }
  for (let i = blocks.length - 1; i >= 0; i--) {
    const rb = blocks[i];
    const d = Math.hypot(player.x - rb.x, player.z - rb.z);
    if (!rb.active || !police.roadblockActive || d > 270) {
      blocks.splice(i, 1);
      continue;
    }
    if (d < 12) {
      const fwdX = -Math.sin(rb.heading);
      const fwdZ = -Math.cos(rb.heading);
      const rightX = Math.cos(rb.heading);
      const rightZ = -Math.sin(rb.heading);
      const dx = player.x - rb.x;
      const dz = player.z - rb.z;
      const along = dx * fwdX + dz * fwdZ;
      const across = dx * rightX + dz * rightZ;
      if (Math.abs(along) < 3.2 && Math.abs(across) <= rb.width * 0.52) {
        const inGap = Math.abs(across - rb.gapOffset) <= rb.gapWidth * 0.5;
        if (inGap && !rb.smashed && player.speedKmh > 40) {
          rb.smashed = true;
          roadblockSmashed = true;
          roadblockBonusCash = 1200;
          police.breakerBonusCash = (police.breakerBonusCash ?? 0) + roadblockBonusCash;
          player.vx *= 0.92;
          player.vz *= 0.92;
          police.lastCallout = 'ROADBLOCK BREACHED! +$1,200 clean smash bonus!';
        } else if (!inGap) {
          // Glancing impact against cruiser barricade edge
          const pushSign = along >= 0 ? 1 : -1;
          player.x += fwdX * pushSign * (3.2 - Math.abs(along));
          player.z += fwdZ * pushSign * (3.2 - Math.abs(along));
          player.vx *= 0.45;
          player.vz *= 0.45;
          player.damage = Math.min(1, player.damage + 0.05);
          rammed = true;
          ramImpact = 14;
        }
      }
    }
  }

  // Pursuit state machine transitions (preserves breakerBonusCash!)
  if (police.heatLevel > 0) {
    police.pursuitTimer += dt;
    const timeBonus = Math.round(police.pursuitTimer * (45 + police.heatLevel * 35));
    police.pursuitBonusCash = timeBonus + (police.breakerBonusCash ?? 0);

    if (anyCloseVisual) {
      police.cooldownProgress = Math.max(0, police.cooldownProgress - dt * (inCover ? 0.12 : 0.4));
      police.overallState = police.heatLevel >= 3 ? 'intercept' : 'pursuit';
      police.lastCallout = STATE_CALLOUTS[police.overallState];
    } else if (closestDist > 120 || inCover) {
      police.overallState = police.cooldownProgress > 0.25 ? 'cooldown' : 'lost';
      const coverBonus = inCover ? 1.75 : 1.0;
      police.cooldownProgress = Math.min(
        1,
        police.cooldownProgress + dt * Math.max(0.06, 0.14 - police.heatLevel * 0.01) * coverBonus,
      );
      police.lastCallout = inCover
        ? 'Out of line of sight in cover. Cooldown accelerated.'
        : STATE_CALLOUTS[police.overallState];

      if (police.cooldownProgress >= 1) {
        escaped = true;
        escapeBonusCash = Math.max(1200, police.pursuitBonusCash);
        police.escapesCount += 1;
        police.heatLevel = 0;
        police.heatPoints = 0;
        police.cooldownProgress = 0;
        police.bustedProgress = 0;
        police.pursuitTimer = 0;
        police.pursuitBonusCash = 0;
        police.breakerBonusCash = 0;
        police.overallState = 'patrol';
        police.lastCallout = `Pursuit evaded! +$${escapeBonusCash.toLocaleString()} escape bonus.`;
      }
    } else {
      police.overallState = 'search';
      police.lastCallout = STATE_CALLOUTS.search;
    }

    if (anyVeryClose && player.speedKmh < 24) {
      police.bustedProgress = Math.min(1, police.bustedProgress + dt * (0.28 + police.heatLevel * 0.04));
      if (police.bustedProgress >= 1) {
        busted = true;
        police.bustsCount += 1;
        police.heatLevel = 0;
        police.heatPoints = 0;
        police.bustedProgress = 0;
        police.cooldownProgress = 0;
        police.pursuitTimer = 0;
        police.pursuitBonusCash = 0;
        police.breakerBonusCash = 0;
        police.overallState = 'patrol';
        police.lastCallout = 'Busted! Vehicle towed to impound.';
      }
    } else {
      police.bustedProgress = Math.max(0, police.bustedProgress - dt * 0.35);
    }

    const distFactor = Math.min(1, Math.max(0, (closestDist - 25) / 140));
    const speedFactor = Math.min(1, player.speedKmh / 240);
    police.escapeProbability = Math.round(
      Math.max(5, Math.min(99, distFactor * 60 + speedFactor * 35 + police.cooldownProgress * 30 - police.heatLevel * 5)),
    );
  } else {
    police.overallState = (police.suspicionTimer ?? 0) > 0.4 ? 'suspicion' : 'patrol';
    police.lastCallout = STATE_CALLOUTS[police.overallState];
    police.escapeProbability = 100;
    police.bustedProgress = 0;
    police.cooldownProgress = 0;
  }

  return {
    busted,
    escaped,
    rammed,
    ramImpact,
    escapeBonusCash,
    spikeHit,
    spikeWarning,
    roadblockSmashed,
    roadblockBonusCash,
  };
}
