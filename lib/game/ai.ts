import { DifficultyLevel, RivalPersonality, Vector2 } from '@/lib/game/types';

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
    laneOffset,
    wheelSpin: 0,
    wobblePhase: Math.random() * Math.PI * 2,
  };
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
): void {
  if (racer.finished || checkpoints.length === 0) {
    racer.vx *= Math.exp(-3 * dt);
    racer.vz *= Math.exp(-3 * dt);
    racer.x += racer.vx * dt;
    racer.z += racer.vz * dt;
    racer.speedKmh = Math.hypot(racer.vx, racer.vz) * 3.6;
    return;
  }

  racer.wobblePhase += dt * (racer.personality === 'unpredictable' ? 1.8 : 0.9);
  const cp = checkpoints[racer.checkpointIndex % checkpoints.length];
  const nextCp = checkpoints[(racer.checkpointIndex + 1) % checkpoints.length];

  // Subtle lateral racing line offset depending on personality
  const dynamicLane =
    racer.personality === 'unpredictable'
      ? Math.sin(racer.wobblePhase) * 4.5
      : racer.personality === 'defensive'
        ? racer.laneOffset * 0.4
        : racer.laneOffset;

  const toX = cp.x - racer.x;
  const toZ = cp.z - racer.z;
  const distToCp = Math.hypot(toX, toZ);
  const segDirX = toX / Math.max(0.01, distToCp);
  const segDirZ = toZ / Math.max(0.01, distToCp);
  const perpX = -segDirZ;
  const perpZ = segDirX;

  const targetX = cp.x + perpX * dynamicLane;
  const targetZ = cp.z + perpZ * dynamicLane;

  const dx = targetX - racer.x;
  const dz = targetZ - racer.z;
  const targetHeading = Math.atan2(-dx, -dz);
  let deltaAngle = targetHeading - racer.heading;
  while (deltaAngle > Math.PI) deltaAngle -= Math.PI * 2;
  while (deltaAngle < -Math.PI) deltaAngle += Math.PI * 2;

  const turnRate =
    racer.personality === 'technical' ? 3.5 : racer.personality === 'drift' ? 2.8 : 3.1;
  racer.heading += Math.max(-turnRate * dt, Math.min(turnRate * dt, deltaAngle * 4.2 * dt));

  // Corner braking anticipation based on turn sharpness into next segment
  let cornerFactor = 1.0;
  if (nextCp && distToCp < 52) {
    const nDirX = nextCp.x - cp.x;
    const nDirZ = nextCp.z - cp.z;
    const nLen = Math.max(0.01, Math.hypot(nDirX, nDirZ));
    const dot = (segDirX * nDirX + segDirZ * nDirZ) / nLen;
    if (dot < 0.6) cornerFactor = racer.personality === 'aggressive' ? 0.72 : racer.personality === 'drift' ? 0.64 : 0.6;
  }

  // Modest rubber-banding (never teleports, stays within realistic +/- 10%)
  const aiProgress = (racer.lap - 1) * checkpoints.length + racer.checkpointIndex - distToCp * 0.002;
  const progressDiff = playerProgressScore - aiProgress;
  const rubberBand = Math.max(0.9, Math.min(1.12, 1 + progressDiff * 0.04));

  const diffMult = difficulty === 'apex' ? 1.08 : difficulty === 'rookie' ? 0.8 : 0.94;
  const baseSpeedKmh =
    racer.maxSpeedKmh * racer.skill * diffMult * cornerFactor * rubberBand *
    (racer.personality === 'speed' ? 1.04 : 1.0);
  const targetSpeedMs = Math.max(12, Math.min(98, baseSpeedKmh / 3.6));

  const fwdX = -Math.sin(racer.heading);
  const fwdZ = -Math.cos(racer.heading);
  const accelRate = racer.personality === 'speed' ? 1.85 : 1.65;
  racer.vx += (fwdX * targetSpeedMs - racer.vx) * Math.min(1, dt * accelRate);
  racer.vz += (fwdZ * targetSpeedMs - racer.vz) * Math.min(1, dt * accelRate);

  racer.x += racer.vx * dt;
  racer.z += racer.vz * dt;
  racer.speedKmh = Math.hypot(racer.vx, racer.vz) * 3.6;
  racer.wheelSpin += (racer.speedKmh / 3.6 / 0.35) * dt;

  // Checkpoint progression
  if (distToCp < 24) {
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
