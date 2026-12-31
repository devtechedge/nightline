import {
  ComputedVehicleStats,
  PerformanceClass,
  TuningSettings,
  UpgradeLevels,
  UpgradeSlot,
  VehicleCustomization,
  VehicleSpec,
} from '@/lib/game/types';

export interface UpgradeSlotDef {
  slot: UpgradeSlot;
  label: string;
  description: string;
  baseCost: number;
  tierNames: [string, string, string, string];
  statFocus: string;
}

export const UPGRADE_SLOTS: UpgradeSlotDef[] = [
  {
    slot: 'engine',
    label: 'Engine Block',
    description: 'Boosts peak torque and top-end power across all gears.',
    baseCost: 2400,
    tierNames: ['Stock', 'Sport', 'Pro', 'Elite'],
    statFocus: 'Power & Top Speed',
  },
  {
    slot: 'turbo',
    label: 'Turbocharger',
    description: 'Builds forced-induction boost pressure at mid-to-high RPM.',
    baseCost: 2800,
    tierNames: ['Stock', 'Twin-Scroll', 'Ball-Bearing', 'Race Spec'],
    statFocus: 'Boost & Acceleration',
  },
  {
    slot: 'ecu',
    label: 'ECU Tune',
    description: 'Sharpens throttle response and raises rev limit.',
    baseCost: 1800,
    tierNames: ['Stock', 'Stage 1', 'Stage 2', 'Custom Map'],
    statFocus: 'Response & Redline',
  },
  {
    slot: 'intake',
    label: 'Cold Air Intake',
    description: 'Feeds denser airflow for cleaner pull above 4,500 RPM.',
    baseCost: 1400,
    tierNames: ['Stock', 'High-Flow', 'Carbon Plenum', 'Velocity Stack'],
    statFocus: 'Top-End Power',
  },
  {
    slot: 'exhaust',
    label: 'Exhaust System',
    description: 'Reduces backpressure and trims rear weight.',
    baseCost: 1600,
    tierNames: ['Stock', 'Cat-Back', 'Titanium Dual', 'Straight Pipe'],
    statFocus: 'Power & Weight',
  },
  {
    slot: 'gearbox',
    label: 'Gearbox',
    description: 'Faster shifts and tighter acceleration delivery.',
    baseCost: 2200,
    tierNames: ['Stock', 'Short Throw', 'Close Ratio', 'Sequential'],
    statFocus: 'Shift Speed',
  },
  {
    slot: 'suspension',
    label: 'Suspension',
    description: 'Lowers body roll and improves directional precision.',
    baseCost: 1900,
    tierNames: ['Stock', 'Lowering Springs', 'Coilovers', 'Track Arms'],
    statFocus: 'Handling',
  },
  {
    slot: 'brakes',
    label: 'Brakes',
    description: 'Shortens stopping distances into tight hairpins.',
    baseCost: 1700,
    tierNames: ['Stock', 'Slotted Rotors', '6-Piston Big', 'Carbon Ceramic'],
    statFocus: 'Braking',
  },
  {
    slot: 'tires',
    label: 'Tires',
    description: 'Raises lateral cornering grip in dry and wet conditions.',
    baseCost: 2000,
    tierNames: ['Street', 'Performance', 'Semi-Slick', 'Soft Compound'],
    statFocus: 'Grip & Launch',
  },
  {
    slot: 'differential',
    label: 'Differential',
    description: 'Balances corner exit traction and drift initiation.',
    baseCost: 1850,
    tierNames: ['Open', '1.5-Way LSD', '2-Way Drift', 'Active Torque'],
    statFocus: 'Corner Exit',
  },
  {
    slot: 'nitrous',
    label: 'Nitrous System',
    description: 'Expands bottle capacity and boost thrust output.',
    baseCost: 2100,
    tierNames: ['Street Shot', 'Dual Fogger', 'Progressive', 'Pro Direct'],
    statFocus: 'Nitrous Boost',
  },
];

export const DEFAULT_UPGRADES: UpgradeLevels = {
  engine: 0,
  turbo: 0,
  ecu: 0,
  intake: 0,
  exhaust: 0,
  gearbox: 0,
  suspension: 0,
  brakes: 0,
  tires: 0,
  differential: 0,
  nitrous: 0,
};

export const DEFAULT_TUNING: TuningSettings = {
  finalDrive: 1.0,
  suspensionStiffness: 1.0,
  brakeBias: 0.56,
  tirePressure: 1.0,
  diffLock: 0.55,
  downforce: 0.45,
  nosBurnRate: 1.0,
};

export function normalizeTuning(raw?: Partial<TuningSettings>): TuningSettings {
  const clamp = (v: unknown, min: number, max: number, fallback: number) =>
    typeof v === 'number' && Number.isFinite(v) ? Math.max(min, Math.min(max, v)) : fallback;
  return {
    finalDrive: clamp(raw?.finalDrive, 0.85, 1.18, DEFAULT_TUNING.finalDrive),
    suspensionStiffness: clamp(raw?.suspensionStiffness, 0.7, 1.4, DEFAULT_TUNING.suspensionStiffness),
    brakeBias: clamp(raw?.brakeBias, 0.35, 0.75, DEFAULT_TUNING.brakeBias),
    tirePressure: clamp(raw?.tirePressure, 0.75, 1.25, DEFAULT_TUNING.tirePressure),
    diffLock: clamp(raw?.diffLock, 0.2, 1.0, DEFAULT_TUNING.diffLock),
    downforce: clamp(raw?.downforce, 0.0, 1.0, DEFAULT_TUNING.downforce),
    nosBurnRate: clamp(raw?.nosBurnRate, 0.7, 1.4, DEFAULT_TUNING.nosBurnRate),
  };
}

export function createDefaultCustomization(spec: VehicleSpec): VehicleCustomization {
  return {
    bodyKit: 0,
    frontBumper: 0,
    rearBumper: 0,
    hood: 0,
    spoiler: spec.geometry.archetype === 'track' || spec.geometry.archetype === 'hypercar' ? 2 : 1,
    sideSkirts: 0,
    rims: 0,
    exhaust: 0,
    paintColor: spec.defaultColor,
    paintAccent: spec.defaultAccent,
    paintFinish: 'metallic',
    windowTint: 0.65,
    neonColor: spec.defaultNeon,
    neonEnabled: true,
    rideHeight: 0,
    licensePlate: 'VSP-01',
    decals: [],
  };
}

export function getUpgradeCost(slot: UpgradeSlot, currentLevel: number): number {
  const def = UPGRADE_SLOTS.find((s) => s.slot === slot);
  if (!def || currentLevel >= 3) return 0;
  const mult = [1, 2.2, 4.1][currentLevel] ?? 1;
  return Math.round((def.baseCost * mult) / 50) * 50;
}

export function getClassFromRating(rating: number): PerformanceClass {
  if (rating >= 380) return 'S+';
  if (rating >= 325) return 'S';
  if (rating >= 270) return 'A';
  if (rating >= 215) return 'B';
  if (rating >= 165) return 'C';
  return 'D';
}

export function computeVehicleStats(
  spec: VehicleSpec,
  upgrades: UpgradeLevels,
  tuningInput?: Partial<TuningSettings>,
): ComputedVehicleStats {
  const h = spec.handling;
  const tune = normalizeTuning(tuningInput);

  const engineMult = 1 + upgrades.engine * 0.085;
  const turboMult = 1 + upgrades.turbo * 0.065;
  const ecuMult = 1 + upgrades.ecu * 0.04;
  const intakeMult = 1 + upgrades.intake * 0.032;
  const exhaustMult = 1 + upgrades.exhaust * 0.03;

  // Final drive trades top speed vs off-the-line torque multiplication
  const fdTorqueMult = 1 + (tune.finalDrive - 1.0) * 0.75;
  const fdTopSpeedMult = 1 - (tune.finalDrive - 1.0) * 0.58;
  // Lower tire pressure improves grip; higher tire pressure promotes drift slip
  const pressureGripMult = 1 + (1.0 - tune.tirePressure) * 0.22;
  // Higher wing downforce boosts grip slightly and adds mild aero drag
  const downforceGripMult = 1 + (tune.downforce - 0.45) * 0.14;
  const downforceDragMult = 1 + (tune.downforce - 0.45) * 0.18;
  // NOS burn rate trades punch vs endurance
  const nosPowerMult = 1 + (tune.nosBurnRate - 1.0) * 0.18;
  const nosCapMult = 1 - (tune.nosBurnRate - 1.0) * 0.35;

  const effectiveMass = Math.max(
    spec.geometry.isBike ? 185 : 950,
    h.mass * (1 - upgrades.exhaust * 0.025 - upgrades.suspension * 0.01),
  );
  const effectiveTorque = h.peakTorque * engineMult * ecuMult * intakeMult * exhaustMult * fdTorqueMult;
  const effectiveTurbo = h.turboBoost * turboMult;
  const effectiveGrip =
    h.gripLateral *
    (1 + upgrades.tires * 0.095 + upgrades.suspension * 0.045 + upgrades.differential * 0.035) *
    pressureGripMult *
    downforceGripMult;
  const effectiveBrake = h.gripBraking * (1 + upgrades.brakes * 0.13 + upgrades.tires * 0.05);
  const effectiveDrag = h.aeroDrag * (1 - upgrades.exhaust * 0.012) * downforceDragMult;
  const topSpeedKmh = Math.round(
    h.maxSpeedKmh *
      (1 + upgrades.engine * 0.035 + upgrades.turbo * 0.028 + upgrades.ecu * 0.02 + upgrades.intake * 0.014) *
      fdTopSpeedMult *
      (1 - (tune.downforce - 0.45) * 0.05),
  );
  const effectiveNitrousPower = h.nitrousPower * (1 + upgrades.nitrous * 0.075) * nosPowerMult;
  const effectiveNitrousCap = h.nitrousCapacity * (1 + upgrades.nitrous * 0.16) * nosCapMult;
  const shiftTime = Math.max(0.08, 0.24 - upgrades.gearbox * 0.048);

  const powerToWeight = (effectiveTorque * effectiveTurbo) / Math.pow(effectiveMass, 0.28);
  const accelScore = Math.min(100, Math.round(powerToWeight * 22));
  const gripScore = Math.min(100, Math.round(effectiveGrip * 56));
  const brakingScore = Math.min(100, Math.round(effectiveBrake * 54));
  const handlingScore = Math.min(
    100,
    Math.round(
      gripScore * 0.55 +
        (100 - Math.min(60, h.oversteerBias * 80)) * 0.25 +
        (upgrades.suspension * 6 + upgrades.differential * 5) +
        (tune.suspensionStiffness - 1.0) * 14,
    ),
  );
  const nitrousScore = Math.min(100, Math.round((effectiveNitrousPower - 1) * 110 + (effectiveNitrousCap - 80) * 0.2));

  const zeroToHundred = Math.max(
    1.8,
    Number((6.9 - (accelScore / 100) * 4.8 - upgrades.gearbox * 0.12).toFixed(1)),
  );

  const rating = Math.round(
    100 +
      (topSpeedKmh - 210) * 0.72 +
      accelScore * 1.1 +
      gripScore * 0.65 +
      brakingScore * 0.38 +
      nitrousScore * 0.25,
  );

  return {
    rating: Math.max(100, Math.min(450, rating)),
    perfClass: getClassFromRating(rating),
    topSpeedKmh,
    accelScore,
    gripScore,
    brakingScore,
    handlingScore,
    nitrousScore,
    zeroToHundred,
    effectiveMass,
    effectiveTorque,
    effectiveGrip,
    effectiveBrake,
    effectiveDrag,
    effectiveNitrousPower,
    effectiveNitrousCap,
    effectiveTurbo,
    shiftTime,
  };
}

export interface DynoPoint {
  rpmNorm: number; // 0..1
  rpm: number;
  torque: number;
  hp: number;
}

/** Computes realistic HP & Torque dyno curves across the rev band. */
export function computeDynoCurve(
  spec: VehicleSpec,
  upgrades: UpgradeLevels,
  steps = 20,
  tuningInput?: Partial<TuningSettings>,
): { points: DynoPoint[]; peakHp: number; peakTorque: number } {
  const stats = computeVehicleStats(spec, upgrades, tuningInput);
  const idle = spec.handling.idleRpm;
  const redline = spec.handling.redlineRpm * (1 + upgrades.ecu * 0.025);
  const baseNm = stats.effectiveTorque * 14.2 * stats.effectiveTurbo;

  const points: DynoPoint[] = [];
  let peakHp = 0;
  let peakTorque = 0;

  for (let i = 0; i <= steps; i++) {
    const x = i / steps;
    const rpm = Math.round(idle + x * (redline - idle));
    let shape: number;
    if (x < 0.25) shape = 0.7 + (x / 0.25) * 0.24;
    else if (x < 0.76) shape = 0.94 + Math.sin(((x - 0.25) / 0.51) * Math.PI) * 0.14;
    else shape = Math.max(0.68, 1.04 - (x - 0.76) * 1.15);

    const torque = Math.round(baseNm * shape);
    const hp = Math.round((torque * rpm) / 7127);
    if (torque > peakTorque) peakTorque = torque;
    if (hp > peakHp) peakHp = hp;
    points.push({ rpmNorm: x, rpm, torque, hp });
  }

  return { points, peakHp, peakTorque };
}

