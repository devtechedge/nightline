import { getGroundHeight } from '@/lib/data/districts';
import type { VehicleSpec } from '@/lib/game/types';

export interface SuspensionCornerOutput {
  /** Compression in meters for [FL, FR, RL, RR] (0 = full droop, 0.16 = bump stop) */
  compression: [number, number, number, number];
  /** Normalized vertical normal load Fz for [FL, FR, RL, RR] (sum ≈ 1.0 at rest) */
  loads: [number, number, number, number];
  /** Terrain-aligned pitch angle in radians */
  terrainPitch: number;
  /** Terrain-aligned roll angle in radians */
  terrainRoll: number;
  /** Dynamic sprung chassis roll angle in radians */
  bodyRoll: number;
  /** Dynamic sprung chassis pitch angle in radians */
  bodyPitch: number;
  /** Anti-roll bar stability bonus factor */
  arbFactor: number;
}

export interface SuspensionInput {
  x: number;
  z: number;
  heading: number;
  grounded: boolean;
  latAccel: number; // m/s^2
  longAccel: number; // m/s^2
  steerInput: number;
  speedKmh: number;
  handlingScore: number;
  suspStiffTune: number; // 0.7..1.4
  prevCompression: [number, number, number, number];
  prevTerrainPitch: number;
  prevTerrainRoll: number;
  prevBodyPitch: number;
  prevBodyRoll: number;
  dt: number;
  spec: VehicleSpec;
  surfaceBumpAmp?: number;
}

const MAX_TRAVEL = 0.16;
const REST_COMP = 0.065;

/**
 * Evaluates 4-corner spring-damper suspension compression, anti-roll bar transfer,
 * dynamic normal loads (Fz), and terrain-aligned pitch/roll angles.
 */
export function stepFourCornerSuspension(inp: SuspensionInput): SuspensionCornerOutput {
  const { dt, spec } = inp;
  const fwdX = -Math.sin(inp.heading);
  const fwdZ = -Math.cos(inp.heading);
  const rightX = Math.cos(inp.heading);
  const rightZ = -Math.sin(inp.heading);

  const hw = spec.geometry.trackWidth * 0.5;
  const hl = spec.geometry.wheelbase * 0.5;
  const stiffFactor = Math.max(0.55, (1.12 - inp.handlingScore * 0.0048) / Math.max(0.7, inp.suspStiffTune));
  const arbFactor = Math.max(0.85, Math.min(1.35, 0.9 + inp.suspStiffTune * 0.25));

  // Corner ground heights
  const hFL = getGroundHeight(inp.x + fwdX * hl - rightX * hw, inp.z + fwdZ * hl - rightZ * hw);
  const hFR = getGroundHeight(inp.x + fwdX * hl + rightX * hw, inp.z + fwdZ * hl + rightZ * hw);
  const hRL = getGroundHeight(inp.x - fwdX * hl - rightX * hw, inp.z - fwdZ * hl - rightZ * hw);
  const hRR = getGroundHeight(inp.x - fwdX * hl + rightX * hw, inp.z - fwdZ * hl + rightZ * hw);

  let targetTerrPitch = 0;
  let targetTerrRoll = 0;
  if (inp.grounded) {
    const frontAvg = (hFL + hFR) * 0.5;
    const rearAvg = (hRL + hRR) * 0.5;
    const leftAvg = (hFL + hRL) * 0.5;
    const rightAvg = (hFR + hRR) * 0.5;
    targetTerrPitch = Math.max(-0.32, Math.min(0.32, Math.atan2(frontAvg - rearAvg, Math.max(1.0, spec.geometry.wheelbase))));
    targetTerrRoll = Math.max(-0.28, Math.min(0.28, Math.atan2(leftAvg - rightAvg, Math.max(0.8, spec.geometry.trackWidth))));
  }

  const terrAlpha = Math.min(1, dt * (inp.grounded ? 10 : 3.5));
  const terrainPitch = inp.prevTerrainPitch + (targetTerrPitch - inp.prevTerrainPitch) * terrAlpha;
  const terrainRoll = inp.prevTerrainRoll + (targetTerrRoll - inp.prevTerrainRoll) * terrAlpha;

  // Dynamic body roll & pitch with sprung damper
  const targetRoll = Math.max(
    -0.145,
    Math.min(0.145, (inp.latAccel * 0.0085 - inp.steerInput * (inp.speedKmh / 240) * 0.062) * stiffFactor),
  );
  const targetPitch = Math.max(-0.085, Math.min(0.085, inp.longAccel * 0.0026 * stiffFactor));
  const bodyRoll = inp.prevBodyRoll + (targetRoll - inp.prevBodyRoll) * Math.min(1, dt * 9);
  const bodyPitch = inp.prevBodyPitch + (targetPitch - inp.prevBodyPitch) * Math.min(1, dt * 8);

  // Longitudinal & lateral weight transfer (CG height ~0.52m, g=9.81)
  const cgH = spec.geometry.isBike ? 0.62 : 0.52;
  const longTransfer = (inp.longAccel / 9.81) * (cgH / Math.max(1.4, spec.geometry.wheelbase)) * 0.48;
  const latTransfer = (inp.latAccel / 9.81) * (cgH / Math.max(1.1, spec.geometry.trackWidth)) * 0.44;
  // Front-rear static split by archetype
  const frontStatic = spec.geometry.archetype === 'supercar' || spec.geometry.archetype === 'hypercar' ? 0.44 : 0.53;
  const rearStatic = 1 - frontStatic;

  const frontLoad = Math.max(0.14, Math.min(0.86, frontStatic - longTransfer));
  const rearLoad = Math.max(0.14, Math.min(0.86, rearStatic + longTransfer));
  const bump = inp.surfaceBumpAmp ?? 0;
  const centerH = (hFL + hFR + hRL + hRR) * 0.25;

  const rawLoads: [number, number, number, number] = [
    Math.max(0.06, Math.min(0.55, frontLoad * 0.5 + latTransfer * 0.5 * arbFactor)),
    Math.max(0.06, Math.min(0.55, frontLoad * 0.5 - latTransfer * 0.5 * arbFactor)),
    Math.max(0.06, Math.min(0.55, rearLoad * 0.5 + latTransfer * 0.5 / arbFactor)),
    Math.max(0.06, Math.min(0.55, rearLoad * 0.5 - latTransfer * 0.5 / arbFactor)),
  ];
  // Normalize loads so total weight sums to 1.0 when grounded
  const loadSum = rawLoads[0] + rawLoads[1] + rawLoads[2] + rawLoads[3];
  const loads: [number, number, number, number] = inp.grounded
    ? [
        rawLoads[0] / loadSum,
        rawLoads[1] / loadSum,
        rawLoads[2] / loadSum,
        rawLoads[3] / loadSum,
      ]
    : [0.02, 0.02, 0.02, 0.02];

  const cornersH = [hFL, hFR, hRL, hRR];
  const compression: [number, number, number, number] = [0, 0, 0, 0];
  const compAlpha = Math.min(1, dt * 16);
  for (let i = 0; i < 4; i++) {
    const heightDelta = inp.grounded ? (cornersH[i] - centerH) * 0.5 : -MAX_TRAVEL;
    const loadComp = inp.grounded ? (loads[i] - 0.25) * 0.14 * stiffFactor : 0;
    const ripple = inp.grounded && bump > 0 ? Math.sin(inp.x * 2.1 + inp.z * 2.3 + i * 1.7) * bump : 0;
    const targetComp = inp.grounded
      ? Math.max(0, Math.min(MAX_TRAVEL, REST_COMP + loadComp + heightDelta + ripple))
      : 0;
    compression[i] = inp.prevCompression[i] + (targetComp - inp.prevCompression[i]) * compAlpha;
  }

  return {
    compression,
    loads,
    terrainPitch,
    terrainRoll,
    bodyRoll,
    bodyPitch,
    arbFactor,
  };
}
