import type { ComputedVehicleStats, InputState, VehiclePhysicsState, VehicleSpec } from '@/lib/game/types';

export type DrivetrainLayout = 'FWD' | 'RWD' | 'AWD';

export function resolveDrivetrainLayout(spec: VehicleSpec): DrivetrainLayout {
  const arch = spec.geometry.archetype;
  if (spec.handling.isElectric || arch === 'hypercar' || spec.id === 'kestrel-rallyx') return 'AWD';
  if (arch === 'hatch') return 'FWD';
  return 'RWD';
}

export function getTorqueCurve(rpmNorm: number, isElectric?: boolean): number {
  const x = Math.max(0, Math.min(1.05, rpmNorm));
  if (isElectric) {
    // Instant maximum EV torque off the line tapering smoothly past 70% speed
    if (x < 0.65) return 1.06;
    return Math.max(0.72, 1.06 - (x - 0.65) * 0.85);
  }
  if (x < 0.25) return 0.72 + (x / 0.25) * 0.22;
  if (x < 0.75) return 0.94 + Math.sin(((x - 0.25) / 0.5) * Math.PI) * 0.14;
  return Math.max(0.68, 1.04 - (x - 0.75) * 1.15);
}

export interface DrivetrainStepResult {
  rpm: number;
  turboSpool: number;
  evBatteryTemp: number;
  evThermalDerate: number;
  torqueMult: number;
  backfirePop: boolean;
  engineBrakingDecel: number;
  lsdYawBias: number;
  layout: DrivetrainLayout;
}

/**
 * Evaluates RPM, turbo spool/lag, EV thermal derate & regen, engine braking,
 * exhaust overrun backfire pops, and LSD yaw locking bias.
 */
export function stepDrivetrain(opts: {
  state: VehiclePhysicsState;
  spec: VehicleSpec;
  stats: ComputedVehicleStats;
  input: InputState;
  absFwd: number;
  maxSpeedMs: number;
  diffLockTune: number;
  dt: number;
}): DrivetrainStepResult {
  const { state, spec, stats, input, absFwd, maxSpeedMs, diffLockTune, dt } = opts;
  const h = spec.handling;
  const maxGears = h.gearRatios.length;
  const layout = resolveDrivetrainLayout(spec);
  const prevSpool = state.turboSpool;

  // RPM calculation from speed + gear ratio
  let rpm = state.rpm;
  if (state.gear === -1) {
    const revNorm = Math.min(1, absFwd / 18);
    rpm = h.idleRpm + revNorm * (h.redlineRpm * 0.7 - h.idleRpm);
  } else {
    const g = Math.max(1, state.gear);
    const prevCap = g === 1 ? 0 : ((maxSpeedMs * (g - 1)) / maxGears) * 0.72;
    const gearCap = (maxSpeedMs * g) / maxGears;
    const norm = Math.max(0, Math.min(1, (absFwd - prevCap) / Math.max(6, gearCap - prevCap)));
    const grindDrop = (state.gearboxGrind ?? 0) * 0.09;
    const targetRpm =
      h.idleRpm +
      (norm * 0.88 +
        (state.shiftCooldown > 0 ? -0.18 - grindDrop : 0) +
        (absFwd < 3 ? input.throttle * 0.35 : 0)) *
        (h.redlineRpm - h.idleRpm);
    rpm += (Math.max(h.idleRpm, Math.min(h.redlineRpm, targetRpm)) - rpm) * Math.min(1, dt * 12);
  }

  // Turbo spool vs EV thermal management
  let turboSpool = state.turboSpool;
  let evBatteryTemp = state.evBatteryTemp ?? 0.25;
  let evThermalDerate = 1.0;

  if (h.isElectric) {
    turboSpool = 0;
    const loadHeat = input.throttle * 0.055 + (state.nitrousActive ? 0.09 : 0);
    const regenCool = input.brake > 0.2 ? 0.025 : 0.04;
    evBatteryTemp = Math.max(0.18, Math.min(1.0, evBatteryTemp + (loadHeat - regenCool) * dt));
    evThermalDerate = evBatteryTemp > 0.78 ? Math.max(0.76, 1.0 - (evBatteryTemp - 0.78) * 1.1) : 1.0;
  } else {
    const antiLag = input.brake > 0.2 && input.throttle > 0.35 && absFwd < 12;
    const targetSpool =
      input.throttle > 0.2 || antiLag ? Math.min(1, (rpm / h.redlineRpm) * 1.15 + (antiLag ? 0.2 : 0)) : 0;
    const spoolRate = input.throttle > 0.2 || antiLag ? 3.4 : 5.2;
    turboSpool += (targetSpool - turboSpool) * Math.min(1, dt * spoolRate);
  }

  // Exhaust overrun / lift-off backfire pops (non-EV high-RPM throttle snap-off or hard shift)
  const liftOffPop =
    !h.isElectric &&
    prevSpool > 0.52 &&
    input.throttle < 0.08 &&
    rpm > h.redlineRpm * 0.58 &&
    absFwd > 12;
  const shiftPop = !h.isElectric && state.shiftCooldown > Math.max(0.04, stats.shiftTime * 0.6) && rpm > h.redlineRpm * 0.62;
  const backfirePop = Boolean(liftOffPop || shiftPop);

  const rpmNorm = (rpm - h.idleRpm) / Math.max(1, h.redlineRpm - h.idleRpm);
  const torqueBase = getTorqueCurve(rpmNorm, h.isElectric);
  const turboMult = h.isElectric ? 1.0 : 1 + turboSpool * (stats.effectiveTurbo - 1) * 0.48;
  const radiatorDerate = (state.radiatorLeak ?? 0) > 0.3 ? Math.max(0.72, 1.0 - (state.radiatorLeak ?? 0) * 0.26) : 1.0;

  // Engine braking / EV regenerative braking when off-throttle
  const engineBrakingDecel =
    input.throttle < 0.06 && absFwd > 2.5
      ? (h.isElectric ? 3.6 : 1.85 + rpmNorm * 2.2) * (state.gear === 1 ? 1.35 : 1.0)
      : 0;

  // LSD lock yaw bias (higher lock boosts mid-corner drift sustain; FWD pulls nose gently straight)
  const lsdBase = layout === 'FWD' ? 0.84 : layout === 'AWD' ? 0.94 : 1.04;
  const lsdYawBias = lsdBase + (diffLockTune - 0.5) * 0.28;

  return {
    rpm,
    turboSpool,
    evBatteryTemp,
    evThermalDerate,
    torqueMult: torqueBase * turboMult * evThermalDerate * radiatorDerate,
    backfirePop,
    engineBrakingDecel,
    lsdYawBias,
    layout,
  };
}
