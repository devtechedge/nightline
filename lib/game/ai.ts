import { DifficultyLevel, RivalPersonality, Vector2 } from '@/lib/game/types';
import { ROAD_WIDTH } from '@/lib/data/districts';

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
    wobblePhase: Math.random() * Math.PI * 2,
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
): void {
  if (racer.finished || checkpoints.length === 0) {
    racer.vx *= Math.exp(-3.2 * dt);
    racer.vz *= Math.exp(-3.2 * dt);
    racer.x += racer.vx * dt;
    racer.z += racer.vz * dt;
    racer.speedKmh = Math.hypot(racer.vx, racer.vz) * 3.6;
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

  // Progress along current road segment [0..1]
  const tAlong = ((racer.x - prevCp.x) * segDirX + (racer.z - prevCp.z) * segDirZ) / segLen;
  const distToCp = Math.hypot(cp.x - racer.x, cp.z - racer.z);

  // Subtle racing line lateral offset strictly within the asphalt lane width
  let desiredLane =
    racer.personality === 'unpredictable'
      ? Math.sin(racer.wobblePhase) * 3.2
      : racer.personality === 'defensive'
        ? racer.laneOffset * 0.45
        : racer.laneOffset;

  // Gentle peer separation so AI racers battle wheel-to-wheel without overlapping
  if (peers) {
    for (const p of peers) {
      if (p.id === racer.id || p.finished) continue;
      const pdx = racer.x - p.x;
      const pdz = racer.z - p.z;
      const pDist = Math.hypot(pdx, pdz);
      if (pDist > 0.01 && pDist < 5.2) {
        const push = (pdx * perpX + pdz * perpZ >= 0 ? 1 : -1) * (5.2 - pDist) * 0.55;
        desiredLane += push;
      }
    }
  }
  desiredLane = Math.max(-5.8, Math.min(5.8, desiredLane));

  // Pure-pursuit look-ahead target strictly along the road corridor (fillets smoothly around corners)
  const lookAheadDist = Math.max(16, Math.min(34, (racer.speedKmh / 3.6) * 0.55 + 12));
  let aimX: number;
  let aimZ: number;
  const distRemaining = Math.max(0, (1 - Math.max(0, tAlong)) * segLen);

  if (nextCp && distRemaining < lookAheadDist) {
    const overshoot = lookAheadDist - distRemaining;
    const nDX = nextCp.x - cp.x;
    const nDZ = nextCp.z - cp.z;
    const nLen = Math.max(1, Math.hypot(nDX, nDZ));
    const nDirX = nDX / nLen;
    const nDirZ = nDZ / nLen;
    const nPerpX = -nDirZ;
    const nPerpZ = nDirX;
    // Start smoothly rounding onto the next road centerline right at the intersection
    const blend = Math.min(1, overshoot / nLen);
    aimX = cp.x + nDirX * (overshoot * (1 - blend * 0.1)) + nPerpX * (desiredLane * 0.4);
    aimZ = cp.z + nDirZ * (overshoot * (1 - blend * 0.1)) + nPerpZ * (desiredLane * 0.4);
  } else {
    const tAim = Math.min(1, Math.max(0, tAlong) + lookAheadDist / segLen);
    aimX = prevCp.x + segDirX * (tAim * segLen) + perpX * desiredLane;
    aimZ = prevCp.z + segDirZ * (tAim * segLen) + perpZ * desiredLane;
  }

  const targetHeading = Math.atan2(-(aimX - racer.x), -(aimZ - racer.z));
  const deltaAngle = normalizeAngle(targetHeading - racer.heading);
  const maxTurnRate = racer.personality === 'technical' ? 4.4 : 4.0;
  const turnStep = Math.max(-maxTurnRate * dt, Math.min(maxTurnRate * dt, deltaAngle * 6.5 * dt));
  racer.heading = normalizeAngle(racer.heading + turnStep);

  // Realistic corner braking anticipation (slows down smoothly 95m ahead of 90-degree intersections!)
  let targetSpeedFactor = 1.0;
  if (nextCp && distToCp < 98) {
    const nDX = nextCp.x - cp.x;
    const nDZ = nextCp.z - cp.z;
    const nLen = Math.max(1, Math.hypot(nDX, nDZ));
    const dot = (segDirX * nDX + segDirZ * nDZ) / nLen;
    if (dot < 0.72) {
      // Sharp corner (e.g. 90-degree city turn -> dot ~ 0): brake down realistically!
      const severity = Math.max(0, Math.min(1, (0.75 - dot) / 0.95));
      const proximity = 1 - Math.max(0, Math.min(1, (distToCp - 14) / 84));
      const cornerSpeedFloor = racer.personality === 'aggressive' ? 0.42 : 0.36;
      targetSpeedFactor = Math.max(cornerSpeedFloor, 1 - severity * proximity * (1 - cornerSpeedFloor));
    }
  }

  // Also slow down if heading isn't lined up with the road yet
  const alignFactor = Math.max(0.45, 1 - Math.min(0.55, Math.abs(deltaAngle) * 0.52));

  // Modest competitive rubber-banding (+/- 10%, toggleable in settings)
  const aiProgress = (racer.lap - 1) * checkpoints.length + racer.checkpointIndex - distToCp * 0.002;
  const progressDiff = playerProgressScore - aiProgress;
  const rubberBand = rubberBanding ? Math.max(0.9, Math.min(1.1, 1 + progressDiff * 0.035)) : 1.0;

  const diffMult = difficulty === 'apex' ? 1.06 : difficulty === 'rookie' ? 0.78 : 0.92;
  const personalityMult =
    racer.personality === 'speed' ? 1.045 : racer.personality === 'drift' ? 0.98 : racer.personality === 'technical' ? 1.02 : 1.0;
  const straightSpeedMs = Math.min(
    88,
    (racer.maxSpeedKmh * racer.skill * diffMult * rubberBand * personalityMult) / 3.6,
  );
  const targetSpeedMs = Math.max(10, straightSpeedMs * targetSpeedFactor * alignFactor);

  const fwdX = -Math.sin(racer.heading);
  const fwdZ = -Math.cos(racer.heading);
  // High lateral grip so velocity tightly tracks facing direction instead of sliding into buildings!
  const currentFwdSpeed = racer.vx * fwdX + racer.vz * fwdZ;
  const rate = targetSpeedMs < currentFwdSpeed ? 3.8 : 2.1;
  const nextSpeed = Math.max(0, currentFwdSpeed + (targetSpeedMs - currentFwdSpeed) * Math.min(1, dt * rate));
  racer.vx = fwdX * nextSpeed;
  racer.vz = fwdZ * nextSpeed;

  racer.x += racer.vx * dt;
  racer.z += racer.vz * dt;

  // Hard safety corridor clamp: AI drivers NEVER plow sideways through skyscrapers!
  const maxCorridorHalf = ROAD_WIDTH * 0.5 - 2.6;
  const inIntersection = distToCp < ROAD_WIDTH * 0.85 || Math.hypot(prevCp.x - racer.x, prevCp.z - racer.z) < ROAD_WIDTH * 0.85;
  if (!inIntersection) {
    const clamped = clampToRoadCorridor(racer.x, racer.z, prevCp, cp, maxCorridorHalf);
    racer.x = clamped.x;
    racer.z = clamped.z;
  }

  racer.speedKmh = nextSpeed * 3.6;
  racer.wheelSpin += (nextSpeed / 0.35) * dt;

  // Clean checkpoint advancement (triggers reliably when entering intersection box)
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
