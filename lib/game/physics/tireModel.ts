import type { SurfaceType, WeatherMode } from '@/lib/game/types';

export interface PacejkaTireParams {
  /** Stiffness factor B (sharpness of peak) */
  B: number;
  /** Shape factor C (peak breadth) */
  C: number;
  /** Peak friction factor D (peak μ) */
  D: number;
  /** Curvature factor E (post-peak falloff) */
  E: number;
}

export interface TireStepInputs {
  slipAngleRad: number;
  slipRatio: number;
  normalLoadNorm: number; // ~0.25 at rest per wheel on 4-wheel car
  surfaceFriction: number;
  surfaceType: SurfaceType;
  weather: WeatherMode;
  speedMs: number;
  tempNorm: number; // 0..1 (peak grip ~0.65)
  wearNorm: number; // 0..1
  tirePressureTune: number; // 0.75..1.25
  camberDeg?: number;
}

export interface TireForceOutput {
  fxNorm: number; // normalized longitudinal force
  fyNorm: number; // normalized lateral force
  selfAlignTorque: number; // pneumatic-trail restoring torque (-1..1)
  hydroplaneFactor: number; // 0..1 (1 = fully dry grip, <1 = aquaplaning loss)
  loadSensitivity: number;
  combinedUtilization: number; // 0..1+ friction ellipse utilization
}

/** Simplified Pacejka Magic Formula producing smooth saturation curves. */
export function pacejkaFormula(slip: number, params: PacejkaTireParams): number {
  const bx = params.B * slip;
  return params.D * Math.sin(params.C * Math.atan(bx - params.E * (bx - Math.atan(bx))));
}

/**
 * Load-sensitive grip multiplier: heavier normal load increases absolute force
 * less than linearly (real tire load sensitivity).
 */
export function computeLoadSensitivity(normalLoadNorm: number): number {
  const fz = Math.max(0.05, Math.min(0.85, normalLoadNorm));
  return Math.max(0.76, Math.min(1.16, 1.09 - (fz - 0.25) * 0.42));
}

/** Hydroplaning factor (1 = dry/no hydroplane, lower = water film lift at speed). */
export function computeHydroplaneFactor(
  surfaceType: SurfaceType,
  weather: WeatherMode,
  speedMs: number,
  wearNorm: number,
): number {
  const waterDepth =
    surfaceType === 'puddle'
      ? 1.0
      : weather === 'heavy-rain'
        ? 0.72
        : weather === 'light-rain' || surfaceType === 'wet-tarmac'
          ? 0.36
          : 0.0;
  if (waterDepth <= 0.01) return 1.0;
  const speedNorm = Math.max(0, (Math.abs(speedMs) - 18) / 55);
  const treadPenalty = 1 + Math.max(0, Math.min(1, wearNorm)) * 0.55;
  const lift = waterDepth * speedNorm * speedNorm * 0.42 * treadPenalty;
  return Math.max(0.42, 1.0 - lift);
}

/** Evaluates combined-slip tire force ellipse and self-aligning torque. */
export function evaluatePacejkaTire(inp: TireStepInputs): TireForceOutput {
  const loadSens = computeLoadSensitivity(inp.normalLoadNorm);
  const hydro = computeHydroplaneFactor(inp.surfaceType, inp.weather, inp.speedMs, inp.wearNorm);
  const tempMult = Math.max(0.82, 1.0 - Math.abs(inp.tempNorm - 0.65) * 0.22);
  const wearMult = Math.max(0.78, 1.0 - Math.max(0, Math.min(1, inp.wearNorm)) * 0.22);
  const pressGrip = 1.0 - (inp.tirePressureTune - 1.0) * 0.22;
  const camberGain = 1.0 + Math.min(0.06, Math.abs(inp.camberDeg ?? -1.5) * 0.014);

  const mu = Math.max(
    0.22,
    inp.surfaceFriction * loadSens * hydro * tempMult * wearMult * pressGrip * camberGain,
  );

  const lateralParams: PacejkaTireParams = { B: 8.4, C: 1.52, D: mu, E: 0.68 };
  const longParams: PacejkaTireParams = { B: 10.5, C: 1.62, D: mu * 1.04, E: 0.72 };

  const rawFy = pacejkaFormula(inp.slipAngleRad, lateralParams);
  const rawFx = pacejkaFormula(inp.slipRatio, longParams);

  // Friction ellipse coupling so braking/power eats lateral grip naturally
  const ux = rawFx / Math.max(0.01, longParams.D);
  const uy = rawFy / Math.max(0.01, lateralParams.D);
  const mag = Math.hypot(ux, uy);
  const scale = mag > 1.0 ? 1.0 / mag : 1.0;

  const fxNorm = rawFx * scale;
  const fyNorm = rawFy * scale;

  // Pneumatic trail peaks around ~6-8° slip angle then drops past breakaway
  const absSlip = Math.abs(inp.slipAngleRad);
  const trail = Math.exp(-absSlip * 5.2) * Math.max(0.15, 1.0 - absSlip * 0.65);
  const satRaw = Math.max(-1, Math.min(1, -fyNorm * trail * 1.65));

  return {
    fxNorm,
    fyNorm,
    selfAlignTorque: Number.isFinite(satRaw) ? satRaw : 0,
    hydroplaneFactor: hydro,
    loadSensitivity: loadSens,
    combinedUtilization: Math.min(1.5, mag),
  };
}
