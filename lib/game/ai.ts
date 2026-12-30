import { DifficultyLevel, RivalPersonality, Vector2 } from '@/lib/game/types';
import { ROAD_WIDTH } from '@/lib/data/districts';
import type { ColliderAABB } from '@/lib/game/physics';

export interface AiRacerState {
  id: string;
  name: string;
  vehicleId: string;
  color: string;
  accent: string;
  personality: RivalPersonality;
  x: number;
  z: number;
  vx: number;
  vz: number;
  heading: number;
  speedKmh: number;
  maxSpeedKmh: number;
  skill: number; // 0.65 - 1.0
  checkpointIndex: number;
  lap: number;
  finished: boolean;
  finishTime: number;
  laneOffset: number;
  wheelSpin: number;
  wobblePhase: number;
  driftVisualYaw?: number; // extra rear slip angle yaw for drift personality visuals
  overtakeSide?: -1 | 1;
  overtakeTimer?: number;
}

export interface AiAwarenessContext {
  playerPos?: Vector2;
  hazards?: readonly Vector2[]; // police cruisers / ambient traffic positions
  colliders?: readonly ColliderAABB[];
}

function deterministicSeedPhase(id: string, laneOffset: number): number {
  let h = 2166136261;
  for (let i = 0; i < id.length; i++) {
    h ^= id.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  h ^= Math.round(laneOffset * 100);
  return ((h >>> 0) % 6283) / 1000;
}

export function createAiRacer(
  id: string,
  name: string,
  vehicleId: string,
  color: string,
  accent: string,
  personality: RivalPersonality,
  x: number,
  z: number,
  heading: number,
  maxSpeedKmh: number,
  skill: number,
  laneOffset: number,
  seedPhase?: number,
): AiRacerState {
  return {
    id,
    name,
    vehicleId,
    color,
    accent,
    personality,
    x,
    z,
    vx: 0,
    vz: 0,
    heading,
    speedKmh: 0,
    maxSpeedKmh,
    skill,
    checkpointIndex: 0,
    lap: 1,
    finished: false,
    finishTime: 0,
    laneOffset: Math.max(-5.5, Math.min(5.5, laneOffset)),
    wheelSpin: 0,
    wobblePhase: seedPhase ?? deterministicSeedPhase(id, laneOffset),
    driftVisualYaw: 0,
    overtakeSide: undefined,
    overtakeTimer: 0,
  };
}

function normalizeAngle(a: number): number {
  let out = a;
  while (out > Math.PI) out -= Math.PI * 2;
  while (out < -Math.PI) out += Math.PI * 2;
  return out;
}

function clampToRoadCorridor(
  x: number,
  z: number,
  segStart: Vector2,
  segEnd: Vector2,
  maxHalfWidth: number,
): { x: number; z: number } {
  const dx = segEnd.x - segStart.x;
  const dz = segEnd.z - segStart.z;
  const lenSq = dx * dx + dz * dz;
  if (lenSq < 1) return { x, z };
  const t = Math.max(-0.15, Math.min(1.15, ((x - segStart.x) * dx + (z - segStart.z) * dz) / lenSq));
  const projX = segStart.x + dx * t;
  const projZ = segStart.z + dz * t;
  const offX = x - projX;
  const offZ = z - projZ;
  const offDist = Math.hypot(offX, offZ);
  if (offDist > maxHalfWidth && offDist > 0.001) {
    const k = maxHalfWidth / offDist;
    return { x: projX + offX * k, z: projZ + offZ * k };
  }
  return { x, z };
}

function pushOutOfColliders(
  x: number,
  z: number,
  radius: number,
  colliders?: readonly ColliderAABB[],
): { x: number; z: number; hit: boolean } {
  if (!colliders || colliders.length === 0) return { x, z, hit: false };
  let ox = x;
  let oz = z;
  let hit = false;
  for (let i = 0; i < colliders.length; i++) {
    const b = colliders[i];
    const cx = Math.max(b.minX, Math.min(ox, b.maxX));
    const cz = Math.max(b.minZ, Math.min(oz, b.maxZ));
    const dx = ox - cx;
    const dz = oz - cz;
    const dSq = dx * dx + dz * dz;
    if (dSq >= radius * radius) continue;
    hit = true;
    const d = Math.sqrt(dSq);
    if (d > 0.001) {
      ox += (dx / d) * (radius - d);
      oz += (dz / d) * (radius - d);
    } else {
      const left = ox - b.minX;
      const right = b.maxX - ox;
      const top = oz - b.minZ;
      const bottom = b.maxZ - oz;
      const m = Math.min(left, right, top, bottom);
      if (m === left) ox = b.minX - radius;
      else if (m === right) ox = b.maxX + radius;
      else if (m === top) oz = b.minZ - radius;
      else oz = b.maxZ + radius;
    }
  }
  return { x: ox, z: oz, hit };
}

export function stepAiRacer(
  racer: AiRacerState,
  checkpoints: Vector2[],
  totalLaps: number,
  isCircuit: boolean,
  dt: number,
  raceTimeSec: number,
  playerProgressScore: number,
  difficulty: DifficultyLevel,
  peers?: AiRacerState[],
  startPos?: Vector2,
  rubberBanding = true,
  awareness?: AiAwarenessContext,
): void {
  if (racer.finished || checkpoints.length === 0) {
    racer.vx *= Math.exp(-3.2 * dt);
    racer.vz *= Math.exp(-3.2 * dt);
    racer.x += racer.vx * dt;
    racer.z += racer.vz * dt;
    racer.speedKmh = Math.hypot(racer.vx, racer.vz) * 3.6;
    racer.driftVisualYaw = (racer.driftVisualYaw ?? 0) * Math.exp(-6 * dt);
    return;
  }

  racer.wobblePhase += dt * (racer.personality === 'unpredictable' ? 1.4 : 0.7);
  const cpIdx = racer.checkpointIndex % checkpoints.length;
  const cp = checkpoints[cpIdx];
  const prevCp =
    racer.checkpointIndex === 0 && racer.lap === 1 && startPos
      ? startPos
      : checkpoints[(cpIdx - 1 + checkpoints.length) % checkpoints.length];
  const nextCp =
    isCircuit || cpIdx + 1 < checkpoints.length
      ? checkpoints[(cpIdx + 1) % checkpoints.length]
      : null;

  const segDX = cp.x - prevCp.x;
  const segDZ = cp.z - prevCp.z;
  const segLen = Math.max(1, Math.hypot(segDX, segDZ));
  const segDirX = segDX / segLen;
  const segDirZ = segDZ / segLen;
  const perpX = -segDirZ;
  const perpZ = segDirX;

  const tAlong = ((racer.x - prevCp.x) * segDirX + (racer.z - prevCp.z) * segDirZ) / segLen;
  const clampedT = Math.max(0, Math.min(1, tAlong));
  const distToCp = Math.hypot(cp.x - racer.x, cp.z - racer.z);

  let desiredLane =
    racer.personality === 'unpredictable'
      ? Math.sin(racer.wobblePhase) * 3.2
      : racer.personality === 'defensive'
        ? racer.laneOffset * 0.45
        : racer.laneOffset;

  // Peer separation so AI racers battle wheel-to-wheel without overlapping
  if (peers) {
    for (const p of peers) {
      if (p.id === racer.id || p.finished) continue;
      const pdx = racer.x - p.x;
      const pdz = racer.z - p.z;
      const pDist = Math.hypot(pdx, pdz);
      if (pDist > 0.01 && pDist < 5.4) {
        const push = (pdx * perpX + pdz * perpZ >= 0 ? 1 : -1) * (5.4 - pDist) * 0.58;
        desiredLane += push;
      }
    }
  }

  if ((racer.overtakeTimer ?? 0) > 0) {
    racer.overtakeTimer = Math.max(0, (racer.overtakeTimer ?? 0) - dt);
    if (racer.overtakeTimer === 0) racer.overtakeSide = undefined;
  }

  let draftingBoost = false;
  const checkDraft = (tx: number, tz: number) => {
    const dx = tx - racer.x;
    const dz = tz - racer.z;
    const d = Math.hypot(dx, dz);
    if (d < 5 || d > 26) return;
    const fwdX = -Math.sin(racer.heading);
    const fwdZ = -Math.cos(racer.heading);
    const ahead = (dx * fwdX + dz * fwdZ) / d;
    if (ahead > 0.92 && racer.speedKmh > 75) draftingBoost = true;
  };

  // Player awareness: avoid blindly rear-ending the player while racing aggressively
  if (awareness?.playerPos) {
    checkDraft(awareness.playerPos.x, awareness.playerPos.z);
    const px = racer.x - awareness.playerPos.x;
    const pz = racer.z - awareness.playerPos.z;
    const pDist = Math.hypot(px, pz);
    const aheadDot = (-px * segDirX - pz * segDirZ) / Math.max(0.1, pDist);
    if (pDist > 0.01 && pDist < 12 && aheadDot > 0.25) {
      if (!racer.overtakeSide) {
        racer.overtakeSide = px * perpX + pz * perpZ >= 0 ? 1 : -1;
        racer.overtakeTimer = 1.1;
      }
      desiredLane += racer.overtakeSide * (12 - pDist) * 0.48;
    }
  }

  // Peer slipstream drafting
  if (peers) {
    for (const p of peers) {
      if (p.id !== racer.id && !p.finished) checkDraft(p.x, p.z);
    }
  }

  // Police / ambient traffic hazard weaving with committed overtake side
  if (awareness?.hazards) {
    for (let i = 0; i < awareness.hazards.length; i++) {
      const h = awareness.hazards[i];
      const hx = racer.x - h.x;
      const hz = racer.z - h.z;
      const hDist = Math.hypot(hx, hz);
      const aheadDot = (-hx * segDirX - hz * segDirZ) / Math.max(0.1, hDist);
      if (hDist > 0.01 && hDist < 16 && aheadDot > 0.3) {
        if (!racer.overtakeSide) {
          racer.overtakeSide = hx * perpX + hz * perpZ >= 0 ? 1 : -1;
          racer.overtakeTimer = 1.15;
        }
        desiredLane += racer.overtakeSide * (16 - hDist) * 0.42;
      }
    }
  }

  desiredLane = Math.max(-5.8, Math.min(5.8, desiredLane));

  // Pure-pursuit look-ahead along road corridor
  const lookAheadDist = Math.max(16, Math.min(34, (racer.speedKmh / 3.6) * 0.55 + 12));
  let aimX: number;
  let aimZ: number;
  const distRemaining = Math.max(0, (1 - clampedT) * segLen);

  if (nextCp && distRemaining < lookAheadDist) {
    const overshoot = lookAheadDist - distRemaining;
    const nDX = nextCp.x - cp.x;
    const nDZ = nextCp.z - cp.z;
    const nLen = Math.max(1, Math.hypot(nDX, nDZ));
    const nDirX = nDX / nLen;
    const nDirZ = nDZ / nLen;
    const nPerpX = -nDirZ;
    const nPerpZ = nDirX;
    const blend = Math.min(1, overshoot / nLen);
    aimX = cp.x + nDirX * (overshoot * (1 - blend * 0.1)) + nPerpX * (desiredLane * 0.4);
    aimZ = cp.z + nDirZ * (overshoot * (1 - blend * 0.1)) + nPerpZ * (desiredLane * 0.4);
  } else {
    const tAim = Math.min(1, clampedT + lookAheadDist / segLen);
    aimX = prevCp.x + segDirX * (tAim * segLen) + perpX * desiredLane;
    aimZ = prevCp.z + segDirZ * (tAim * segLen) + perpZ * desiredLane;
  }

  const targetHeading = Math.atan2(-(aimX - racer.x), -(aimZ - racer.z));
  const deltaAngle = normalizeAngle(targetHeading - racer.heading);
  const maxTurnRate = racer.personality === 'technical' ? 4.4 : 4.0;
  const turnStep = Math.max(-maxTurnRate * dt, Math.min(maxTurnRate * dt, deltaAngle * 6.5 * dt));
  racer.heading = normalizeAngle(racer.heading + turnStep);

  // Genuine drift personality rear slip-angle yaw & countersteer feel on corners
  const isCornering = Math.abs(deltaAngle) > 0.14 && racer.speedKmh > 65;
  const targetDriftYaw =
    racer.personality === 'drift' && isCornering
      ? Math.max(-0.42, Math.min(0.42, deltaAngle * 1.15))
      : 0;
  racer.driftVisualYaw =
    (racer.driftVisualYaw ?? 0) + (targetDriftYaw - (racer.driftVisualYaw ?? 0)) * Math.min(1, dt * 6.5);

  // Corner braking anticipation
  let targetSpeedFactor = 1.0;
  if (nextCp && distToCp < 98) {
    const nDX = nextCp.x - cp.x;
    const nDZ = nextCp.z - cp.z;
    const nLen = Math.max(1, Math.hypot(nDX, nDZ));
    const dot = (segDirX * nDX + segDirZ * nDZ) / nLen;
    if (dot < 0.72) {
      const severity = Math.max(0, Math.min(1, (0.75 - dot) / 0.95));
      const proximity = 1 - Math.max(0, Math.min(1, (distToCp - 14) / 84));
      const cornerSpeedFloor = racer.personality === 'aggressive' ? 0.42 : racer.personality === 'drift' ? 0.4 : 0.36;
      targetSpeedFactor = Math.max(cornerSpeedFloor, 1 - severity * proximity * (1 - cornerSpeedFloor));
    }
  }

  const alignFactor = Math.max(0.45, 1 - Math.min(0.55, Math.abs(deltaAngle) * 0.52));

  // Normalized segment progress rubber-banding (fixes raw distToCp scaling bug!)
  const aiProgress = (racer.lap - 1) * checkpoints.length + racer.checkpointIndex + clampedT;
  const progressDiff = playerProgressScore - aiProgress;
  const rubberBand = rubberBanding ? Math.max(0.9, Math.min(1.1, 1 + progressDiff * 0.04)) : 1.0;

  const diffMult = difficulty === 'apex' ? 1.06 : difficulty === 'rookie' ? 0.78 : 0.92;
  const personalityMult =
    racer.personality === 'speed' ? 1.045 : racer.personality === 'drift' ? 0.985 : racer.personality === 'technical' ? 1.02 : 1.0;
  const draftMult = draftingBoost ? 1.05 : 1.0;
  const straightSpeedMs = Math.min(
    90,
    (racer.maxSpeedKmh * racer.skill * diffMult * rubberBand * personalityMult * draftMult) / 3.6,
  );
  const targetSpeedMs = Math.max(10, straightSpeedMs * targetSpeedFactor * alignFactor);

  const fwdX = -Math.sin(racer.heading);
  const fwdZ = -Math.cos(racer.heading);
  const currentFwdSpeed = racer.vx * fwdX + racer.vz * fwdZ;
  const rate = targetSpeedMs < currentFwdSpeed ? 3.8 : 2.1;
  const nextSpeed = Math.max(0, currentFwdSpeed + (targetSpeedMs - currentFwdSpeed) * Math.min(1, dt * rate));
  racer.vx = fwdX * nextSpeed;
  racer.vz = fwdZ * nextSpeed;

  racer.x += racer.vx * dt;
  racer.z += racer.vz * dt;

  // Road corridor safety clamp + intersection building collision pushout
  const maxCorridorHalf = ROAD_WIDTH * 0.5 - 2.6;
  const inIntersection =
    distToCp < ROAD_WIDTH * 0.85 || Math.hypot(prevCp.x - racer.x, prevCp.z - racer.z) < ROAD_WIDTH * 0.85;
  if (!inIntersection) {
    const clamped = clampToRoadCorridor(racer.x, racer.z, prevCp, cp, maxCorridorHalf);
    racer.x = clamped.x;
    racer.z = clamped.z;
  }
  if (awareness?.colliders && awareness.colliders.length > 0) {
    const pushed = pushOutOfColliders(racer.x, racer.z, 2.2, awareness.colliders);
    racer.x = pushed.x;
    racer.z = pushed.z;
    if (pushed.hit) {
      racer.vx *= 0.6;
      racer.vz *= 0.6;
    }
  }

  racer.speedKmh = nextSpeed * 3.6;
  racer.wheelSpin += (nextSpeed / 0.35) * dt;

  if (distToCp < 20 || (tAlong >= 0.98 && Math.abs((racer.x - cp.x) * perpX + (racer.z - cp.z) * perpZ) < 15)) {
    racer.checkpointIndex += 1;
    if (racer.checkpointIndex >= checkpoints.length) {
      if (isCircuit && racer.lap < totalLaps) {
        racer.lap += 1;
        racer.checkpointIndex = 0;
      } else {
        racer.finished = true;
        racer.finishTime = raceTimeSec;
      }
    }
  }
}
