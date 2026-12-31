import {
  AssistPreset,
  ComputedVehicleStats,
  DragState,
  InputState,
  TuningSettings,
  VehiclePhysicsState,
  VehicleSpec,
  WeatherMode,
} from '@/lib/game/types';
import { getGroundHeight, getSurfaceAt, WORLD_HALF_SIZE } from '@/lib/data/districts';
import type { SpatialHashGrid } from '@/lib/game/spatialHash';

export interface ColliderAABB {
  minX: number;
  maxX: number;
  minZ: number;
  maxZ: number;
  height?: number;
}

export function createInitialPhysicsState(
  x = 0,
  z = -20,
  heading = 0,
  spec?: VehicleSpec,
): VehiclePhysicsState {
  return {
    x,
    y: getGroundHeight(x, z),
    z,
    vx: 0,
    vy: 0,
    vz: 0,
    heading,
    angularVel: 0,
    speedMs: 0,
    speedKmh: 0,
    rpm: spec?.handling.idleRpm ?? 950,
    gear: 1,
    shiftCooldown: 0,
    steerAngle: 0,
    driftAngleDeg: 0,
    isDrifting: false,
    driftScoreCurrent: 0,
    driftMultiplier: 1,
    driftChainTimer: 0,
    driftTotalScore: 0,
    driftDistanceM: 0,
    tireTemp: 0.45,
    nitrous: 1.0,
    nitrousActive: false,
    turboSpool: 0,
    damage: 0,
    suspensionRoll: 0,
    suspensionPitch: 0,
    wheelSpin: 0,
    grounded: true,
    airTime: 0,
    lastLandingImpact: 0,
    braking: false,
    burnout: false,
    distanceTraveledM: 0,
    surface: 'dry-asphalt',
    drafting: 0,
    wheelieAngle: 0,
    bikeLean: 0,
    latG: 0,
    longG: 0,
    slipAngleDeg: 0,
    tirePunctureTimer: 0,
    spinTorque: 0,
    lastImpactIntensity: 0,
    shiftLight: false,
    reversing: false,
    brakeHeat: 0,
    lastDriftDir: 0,
    driftTransitions: 0,
    terrainPitch: 0,
    terrainRoll: 0,
    wheelTemps: [0.45, 0.45, 0.45, 0.45],
    wheelWear: [0, 0, 0, 0],
    puncturedSide: 0,
  };
}

/**
 * Computes slipstream / drafting factor (0..1) when following closely behind
 * a lead vehicle along its forward axis.
 */
export function computeDraftFactor(
  playerX: number,
  playerZ: number,
  playerHeading: number,
  playerSpeedMs: number,
  leadPositions: readonly { x: number; z: number }[],
): number {
  if (playerSpeedMs < 18 || leadPositions.length === 0) return 0;
  const fwdX = -Math.sin(playerHeading);
  const fwdZ = -Math.cos(playerHeading);
  let best = 0;
  for (let i = 0; i < leadPositions.length; i++) {
    const dx = leadPositions[i].x - playerX;
    const dz = leadPositions[i].z - playerZ;
    const ahead = dx * fwdX + dz * fwdZ;
    if (ahead < 4.5 || ahead > 34) continue;
    const lateral = Math.abs(dx * fwdZ - dz * fwdX);
    if (lateral > 2.8) continue;
    const distFactor = 1 - Math.abs(ahead - 14) / 22;
    const latFactor = 1 - lateral / 2.8;
    const strength = Math.max(0, Math.min(1, distFactor * latFactor * 1.15));
    if (strength > best) best = strength;
  }
  return best;
}

function getTorqueCurve(rpmNorm: number): number {
  // Smooth realistic peak between 55% and 82% of redline with strong street-arcade low-end pull
  const x = Math.max(0, Math.min(1.05, rpmNorm));
  if (x < 0.25) return 0.72 + (x / 0.25) * 0.22;
  if (x < 0.75) return 0.94 + Math.sin(((x - 0.25) / 0.5) * Math.PI) * 0.14;
  return Math.max(0.68, 1.04 - (x - 0.75) * 1.15);
}

export interface AssistTuning {
  tcsGripScale: number;
  absWetBrakeMult: number;
  driftAssistScale: number;
  counterSteerGain: number;
  spinDampMult: number;
}

export function getAssistTuning(preset: AssistPreset = 'street'): AssistTuning {
  if (preset === 'arcade') {
    return {
      tcsGripScale: 1.12,
      absWetBrakeMult: 1.0,
      driftAssistScale: 1.25,
      counterSteerGain: 0.032,
      spinDampMult: 1.4,
    };
  }
  if (preset === 'sim-lite') {
    return {
      tcsGripScale: 0.92,
      absWetBrakeMult: 0.82,
      driftAssistScale: 0.9,
      counterSteerGain: 0.008,
      spinDampMult: 0.78,
    };
  }
  return {
    tcsGripScale: 1.0,
    absWetBrakeMult: 0.94,
    driftAssistScale: 1.0,
    counterSteerGain: 0.022,
    spinDampMult: 1.0,
  };
}

export interface PhysicsStepOptions {
  dt: number;
  spec: VehicleSpec;
  stats: ComputedVehicleStats;
  input: InputState;
  weather: WeatherMode;
  manualTransmission: boolean;
  assistPreset?: AssistPreset;
  tuning?: Partial<TuningSettings>;
  colliders?: ColliderAABB[];
  colliderGrid?: SpatialHashGrid<ColliderAABB>;
  disableMovement?: boolean;
  draftFactor?: number;
}

export interface PhysicsStepResult {
  collided: boolean;
  impactSpeed: number;
  gearChanged: boolean;
  landed: boolean;
}

export function stepVehiclePhysics(
  state: VehiclePhysicsState,
  opts: PhysicsStepOptions,
): PhysicsStepResult {
  const { dt, spec, stats, input, weather, manualTransmission, disableMovement } = opts;
  const assist = getAssistTuning(opts.assistPreset ?? 'street');
  const tune = opts.tuning;
  const suspStiffTune = tune?.suspensionStiffness ?? 1.0;
  const brakeBiasTune = tune?.brakeBias ?? 0.56;
  const tirePressTune = tune?.tirePressure ?? 1.0;
  const diffLockTune = tune?.diffLock ?? 0.55;
  const downforceTune = tune?.downforce ?? 0.45;
  const nosBurnTune = tune?.nosBurnRate ?? 1.0;
  const h = spec.handling;
  const maxGears = h.gearRatios.length;

  let collided = false;
  let impactSpeed = 0;
  let gearChanged = false;
  let landed = false;

  // Forward unit vector: heading = 0 faces -Z, positive heading turns left (CCW)
  const fwdX = -Math.sin(state.heading);
  const fwdZ = -Math.cos(state.heading);
  const rightX = Math.cos(state.heading);
  const rightZ = -Math.sin(state.heading);

  const forwardSpeed = state.vx * fwdX + state.vz * fwdZ;
  const lateralSpeed = state.vx * rightX + state.vz * rightZ;

  state.shiftCooldown = Math.max(0, state.shiftCooldown - dt);
  state.lastLandingImpact = Math.max(0, state.lastLandingImpact - dt * 3);

  // Manual shifting triggers
  if (manualTransmission && state.shiftCooldown <= 0) {
    if (input.shiftUp && state.gear < maxGears) {
      state.gear = state.gear === -1 ? 1 : state.gear + 1;
      state.shiftCooldown = stats.shiftTime;
      gearChanged = true;
    } else if (input.shiftDown && state.gear > -1) {
      state.gear = state.gear === 1 ? -1 : state.gear - 1;
      state.shiftCooldown = stats.shiftTime;
      gearChanged = true;
    }
  }

  // Staging lock (e.g. during countdown / drag staging): rev engine freely!
  if (disableMovement) {
    const targetRpm = h.idleRpm + input.throttle * (h.redlineRpm * 0.94 - h.idleRpm);
    state.rpm += (targetRpm - state.rpm) * Math.min(1, dt * 8);
    state.turboSpool += (input.throttle * 0.9 - state.turboSpool) * Math.min(1, dt * 4);
    state.steerAngle += (input.steer * 0.42 - state.steerAngle) * Math.min(1, dt * 10);
    state.braking = input.brake > 0.1;
    state.burnout = input.throttle > 0.6 && input.brake > 0.4;
    state.vx = 0;
    state.vz = 0;
    state.speedMs = 0;
    state.speedKmh = 0;
    state.nitrousActive = false;
    return { collided: false, impactSpeed: 0, gearChanged: false, landed: false };
  }

  const maxSpeedMs = stats.topSpeedKmh / 3.6;
  const absSpeed = Math.hypot(state.vx, state.vz);
  const absFwd = Math.abs(forwardSpeed);

  // Spike strip puncture timer recovery + asymmetric pull side
  state.tirePunctureTimer = Math.max(0, (state.tirePunctureTimer ?? 0) - dt);
  const punctured = (state.tirePunctureTimer ?? 0) > 0;
  if (punctured && !state.puncturedSide) {
    state.puncturedSide = Math.abs(Math.sin(state.x * 0.31 + state.z * 0.17)) > 0.5 ? 1 : -1;
  } else if (!punctured) {
    state.puncturedSide = 0;
  }
  const punctureMult = punctured ? 0.52 : 1.0;

  // Slipstream drafting bonus
  const draft = Math.max(0, Math.min(1, opts.draftFactor ?? 0));
  state.drafting = draft;

  // Multi-surface friction, drag, downforce, tire wear, and temperature curve (peak grip ~0.65)
  const surf = getSurfaceAt(state.x, state.z, weather);
  state.surface = surf.type;
  const tempPenalty = 1 - Math.abs(state.tireTemp - 0.65) * 0.14;
  const wearArr = state.wheelWear ?? [0, 0, 0, 0];
  const avgWear = (wearArr[0] + wearArr[1] + wearArr[2] + wearArr[3]) * 0.25;
  const wearGripMult = Math.max(0.84, 1 - avgWear * 0.14);
  const downforceBonus = 1 + downforceTune * Math.min(0.22, (absFwd * absFwd) * 0.000048);
  const damageFactor = 1 - state.damage * 0.22;
  // Physical weight transfer shifts available grip slightly under dive/squat/roll
  const loadTransferPenalty = Math.max(0.86, 1 - Math.abs(state.suspensionRoll) * 0.55 - Math.abs(state.suspensionPitch) * 0.45);
  const effectiveGrip =
    stats.effectiveGrip *
    surf.friction *
    tempPenalty *
    wearGripMult *
    downforceBonus *
    punctureMult *
    loadTransferPenalty *
    assist.tcsGripScale;

  // Automatic transmission shifting
  if (!manualTransmission && state.shiftCooldown <= 0) {
    if (forwardSpeed < -0.5 && input.brake > 0.1 && input.throttle < 0.1) {
      if (state.gear !== -1) {
        state.gear = -1;
        gearChanged = true;
      }
    } else if (state.gear === -1 && input.throttle > 0.15 && forwardSpeed > -1.2) {
      state.gear = 1;
      gearChanged = true;
    } else if (state.gear >= 1) {
      const gearSpeedCap = (maxSpeedMs * state.gear) / maxGears;
      const ratio = absFwd / Math.max(8, gearSpeedCap);
      if (ratio > 0.96 && state.gear < maxGears && input.throttle > 0.2) {
        state.gear += 1;
        state.shiftCooldown = stats.shiftTime;
        gearChanged = true;
      } else if (ratio < 0.56 && state.gear > 1) {
        state.gear -= 1;
        state.shiftCooldown = stats.shiftTime * 0.7;
        gearChanged = true;
      }
    }
  }

  // Nitrous boost management
  const wantsNitrous = input.nitrous && state.nitrous > 0.02 && input.throttle > 0.1;
  state.nitrousActive = wantsNitrous;
  if (wantsNitrous) {
    const drainRate = (1 / Math.max(2.2, stats.effectiveNitrousCap / 24)) * nosBurnTune * dt;
    state.nitrous = Math.max(0, state.nitrous - drainRate);
  } else {
    // Passive regen scales with drifting, drafting slipstream, and high speed
    const regen = (state.isDrifting ? 0.09 : 0.022) + draft * 0.075;
    state.nitrous = Math.min(1, state.nitrous + regen * dt);
  }

  // Turbo spool builds under throttle
  const targetSpool = input.throttle > 0.2 ? Math.min(1, (state.rpm / h.redlineRpm) * 1.15) : 0;
  state.turboSpool += (targetSpool - state.turboSpool) * Math.min(1, dt * (input.throttle > 0.2 ? 3.2 : 5.5));

  // RPM calculation from speed + gear ratio
  if (state.gear === -1) {
    const revNorm = Math.min(1, absFwd / 18);
    state.rpm = h.idleRpm + revNorm * (h.redlineRpm * 0.7 - h.idleRpm);
  } else {
    const g = Math.max(1, state.gear);
    const prevCap = g === 1 ? 0 : (maxSpeedMs * (g - 1)) / maxGears * 0.72;
    const gearCap = (maxSpeedMs * g) / maxGears;
    const norm = Math.max(0, Math.min(1, (absFwd - prevCap) / Math.max(6, gearCap - prevCap)));
    const targetRpm =
      h.idleRpm +
      (norm * 0.88 + (state.shiftCooldown > 0 ? -0.18 : 0) + (absFwd < 3 ? input.throttle * 0.35 : 0)) *
        (h.redlineRpm - h.idleRpm);
    state.rpm += (Math.max(h.idleRpm, Math.min(h.redlineRpm, targetRpm)) - state.rpm) * Math.min(1, dt * 12);
  }

  // Acceleration / braking forces
  const rpmNorm = (state.rpm - h.idleRpm) / Math.max(1, h.redlineRpm - h.idleRpm);
  const torqueFactor = getTorqueCurve(rpmNorm);
  const turboMult = 1 + state.turboSpool * (stats.effectiveTurbo - 1) * 0.48;
  const shiftCut = state.shiftCooldown > 0 ? 0.35 : 1.0;
  const nitrousMult = state.nitrousActive ? stats.effectiveNitrousPower : 1.0;
  const peakAccel = stats.effectiveTorque * damageFactor * (1.28 - (stats.effectiveMass - 1100) * 0.00018);

  let accelFwd = 0;
  let reversing = false;

  if (input.throttle > 0.02) {
    if (forwardSpeed < -2.0) {
      // Braking while reversing
      accelFwd += 36 * stats.effectiveBrake * input.throttle;
    } else {
      const gearBonus = state.gear === 1 ? 1.54 : state.gear === 2 ? 1.2 : 1.0;
      const draftBoost = 1 + draft * 0.14;
      const topSpeedTaper = state.nitrousActive
        ? 1 - Math.max(0, (absFwd - maxSpeedMs * 1.16) / 28)
        : 1 - Math.max(0, (absFwd - maxSpeedMs * (0.9 + draft * 0.06)) / Math.max(8, maxSpeedMs * 0.22));
      accelFwd +=
        peakAccel *
        torqueFactor *
        turboMult *
        shiftCut *
        nitrousMult *
        draftBoost *
        punctureMult *
        gearBonus *
        input.throttle *
        Math.max(0.08, topSpeedTaper);
    }
  }

  state.braking = false;
  if (input.brake > 0.02) {
    if (forwardSpeed > 1.5) {
      state.braking = true;
      const brakeSurface = surf.friction * (surf.type === 'puddle' ? 0.85 * assist.absWetBrakeMult : 1.0);
      accelFwd -= 34 * stats.effectiveBrake * brakeSurface * input.brake;
    } else {
      reversing = true;
      const revTaper = 1 - Math.max(0, (Math.abs(forwardSpeed) - 16) / 6);
      accelFwd -= 16 * input.brake * Math.max(0, revTaper);
    }
  }
  state.reversing = reversing || state.gear === -1;

  // Handbrake longitudinal drag
  if (input.handbrake && absFwd > 1.5) {
    accelFwd -= Math.sign(forwardSpeed) * 14 * surf.friction;
  }

  // Aerodynamic drag (reduced in slipstream!) + multi-surface rolling resistance
  const aeroDragMult = 1 - draft * 0.28;
  const aeroDecel = stats.effectiveDrag * aeroDragMult * 0.0021 * forwardSpeed * Math.abs(forwardSpeed);
  const rollingRes =
    (input.throttle < 0.05 && !reversing ? 4.8 : 1.2) * surf.drag * Math.sign(forwardSpeed) * Math.min(1, absFwd);
  accelFwd -= aeroDecel + rollingRes;

  // Steering response depends on speed + gentle countersteer assist during slides
  const steerSpeedFactor = Math.max(0.42, 1 - (absFwd / Math.max(40, maxSpeedMs)) * 0.48);
  const maxSteerAngle = spec.geometry.isBike ? 0.54 : 0.46;
  const counterAssist =
    absFwd > 14 && Math.abs(lateralSpeed) > 3.2 && input.steer === 0
      ? Math.max(-0.24, Math.min(0.24, -lateralSpeed * assist.counterSteerGain))
      : 0;
  const targetSteer = (input.steer + counterAssist) * maxSteerAngle * steerSpeedFactor;
  state.steerAngle += (targetSteer - state.steerAngle) * Math.min(1, dt * (input.steer !== 0 ? 11.5 : 14));

  // Handbrake and lateral grip / drift dynamics (hydroplaning in puddles!)
  const speedRatioForTurn = Math.min(1, absFwd / 9);
  const directionSign = forwardSpeed >= -0.4 ? 1 : -1;
  const isSlipping =
    (input.handbrake && absFwd > 6) ||
    (Math.abs(lateralSpeed) > 2.4 && absFwd > 9) ||
    (Math.abs(input.steer) > 0.55 && absFwd > 16 && (weather === 'heavy-rain' || surf.type === 'puddle'));

  const yawScale = spec.geometry.isBike ? 2.82 : 2.28;
  // Trail-braking / lift-off weight transfer shifts load forward and enhances turn-in rotation
  const liftOffRotate =
    absFwd > 18 && input.throttle < 0.08 && Math.abs(input.steer) > 0.25 ? 1.14 : 1.0;
  const trailBrakeRotate =
    state.braking && Math.abs(input.steer) > 0.2 && absFwd > 14
      ? 1.12 + (0.65 - brakeBiasTune) * 0.45
      : 1.0;
  const diffYawBoost = 0.92 + diffLockTune * 0.22;
  const driftYawBonus = input.handbrake
    ? 1.55 * assist.driftAssistScale * diffYawBoost
    : isSlipping
      ? (1.22 + h.oversteerBias * 0.45) * assist.driftAssistScale * diffYawBoost
      : 1.0;
  const puncturePullYaw =
    punctured && absFwd > 5 ? (state.puncturedSide ?? 0) * Math.min(0.42, absFwd * 0.016) : 0;
  const targetAngVel =
    input.steer * yawScale * steerSpeedFactor * driftYawBonus * liftOffRotate * trailBrakeRotate * speedRatioForTurn * directionSign +
    puncturePullYaw;

  // Decay collision spin torque naturally (higher damping in Arcade mode)
  state.spinTorque = (state.spinTorque ?? 0) * Math.exp(-5.5 * assist.spinDampMult * dt);
  const yawResp = isSlipping ? 6.5 : 11.2;
  state.angularVel += (targetAngVel - state.angularVel) * Math.min(1, dt * yawResp);
  state.heading += (state.angularVel + (state.spinTorque ?? 0)) * dt;

  // Transform velocity into new heading basis
  const nFwdX = -Math.sin(state.heading);
  const nFwdZ = -Math.cos(state.heading);
  const nRightX = Math.cos(state.heading);
  const nRightZ = -Math.sin(state.heading);

  let nextFwd = state.vx * nFwdX + state.vz * nFwdZ + accelFwd * dt;
  let nextLat = state.vx * nRightX + state.vz * nRightZ;

  // Apply lateral grip damping (scaled by tire pressure & diff lock tuning)
  const baseLatDamp = effectiveGrip * 7.6;
  const driftSlipTune = 0.85 + (tirePressTune - 0.75) * 0.65;
  const driftDamp = input.handbrake
    ? 1.55 / (h.driftSlipFactor * driftSlipTune)
    : isSlipping
      ? 2.8 / (h.driftSlipFactor * driftSlipTune)
      : baseLatDamp;

  // Slight natural kick-out when initiating turn at high speed with handbrake
  if (input.handbrake && Math.abs(input.steer) > 0.25 && absFwd > 10) {
    nextLat -= input.steer * (3.2 + h.oversteerBias * 4) * (0.85 + diffLockTune * 0.35) * dt;
  }

  nextLat *= Math.exp(-Math.max(1.2, driftDamp) * dt);

  // Soft speed cap (with rim-scrape speed cap while tires are punctured)
  const rimCap = punctured ? Math.min(maxSpeedMs, 26) : maxSpeedMs;
  const topCap = state.nitrousActive ? rimCap * 1.18 : rimCap * 1.03;
  nextFwd = Math.max(-20, Math.min(topCap, nextFwd));

  state.vx = nFwdX * nextFwd + nRightX * nextLat;
  state.vz = nFwdZ * nextFwd + nRightZ * nextLat;

  // Integrate position
  const prevX = state.x;
  const prevZ = state.z;
  state.x += state.vx * dt;
  state.z += state.vz * dt;

  // World perimeter soft containment (coastal barriers)
  const limit = WORLD_HALF_SIZE - 14;
  if (state.x < -limit) {
    state.x = -limit;
    impactSpeed = Math.max(impactSpeed, Math.abs(state.vx));
    state.vx = Math.abs(state.vx) * 0.35;
    collided = true;
  } else if (state.x > limit) {
    state.x = limit;
    impactSpeed = Math.max(impactSpeed, Math.abs(state.vx));
    state.vx = -Math.abs(state.vx) * 0.35;
    collided = true;
  }
  if (state.z < -limit) {
    state.z = -limit;
    impactSpeed = Math.max(impactSpeed, Math.abs(state.vz));
    state.vz = Math.abs(state.vz) * 0.35;
    collided = true;
  } else if (state.z > limit) {
    state.z = limit;
    impactSpeed = Math.max(impactSpeed, Math.abs(state.vz));
    state.vz = -Math.abs(state.vz) * 0.35;
    collided = true;
  }

  // Building & barrier AABB collisions (O(1) spatial hash grid when available)
  const radius = spec.geometry.isBike ? 0.58 : Math.max(1.15, spec.geometry.width * 0.62);
  const candidates = opts.colliderGrid
    ? opts.colliderGrid.query(state.x, state.z, radius + 2.5)
    : opts.colliders ?? [];
  if (candidates.length > 0) {
    for (let i = 0; i < candidates.length; i++) {
      const box = candidates[i];
      const closestX = Math.max(box.minX, Math.min(state.x, box.maxX));
      const closestZ = Math.max(box.minZ, Math.min(state.z, box.maxZ));
      const dx = state.x - closestX;
      const dz = state.z - closestZ;
      const distSq = dx * dx + dz * dz;
      if (distSq < radius * radius) {
        const dist = Math.sqrt(distSq);
        let nx = 0;
        let nz = 0;
        let pen = 0;
        if (dist > 0.0001) {
          nx = dx / dist;
          nz = dz / dist;
          pen = radius - dist;
        } else {
          const dl = Math.abs(state.x - box.minX);
          const dr = Math.abs(box.maxX - state.x);
          const dtz = Math.abs(state.z - box.minZ);
          const db = Math.abs(box.maxZ - state.z);
          const m = Math.min(dl, dr, dtz, db);
          if (m === dl) {
            nx = -1;
            pen = dl + radius;
          } else if (m === dr) {
            nx = 1;
            pen = dr + radius;
          } else if (m === dtz) {
            nz = -1;
            pen = dtz + radius;
          } else {
            nz = 1;
            pen = db + radius;
          }
        }
        state.x += nx * pen;
        state.z += nz * pen;

        const vn = state.vx * nx + state.vz * nz;
        if (vn < 0) {
          const hitSpeed = -vn;
          impactSpeed = Math.max(impactSpeed, hitSpeed);
          state.vx -= 1.38 * vn * nx;
          state.vz -= 1.38 * vn * nz;
          state.vx *= 0.88;
          state.vz *= 0.88;
          // Velocity-dependent glancing spin torque
          const cross = nFwdX * nz - nFwdZ * nx;
          state.spinTorque = Math.max(-2.8, Math.min(2.8, (state.spinTorque ?? 0) + cross * Math.min(1.8, hitSpeed * 0.08)));
          collided = true;
          if (hitSpeed > 8) {
            state.damage = Math.min(1, state.damage + (hitSpeed - 8) * 0.006);
          }
        }
      }
    }
  }
  state.lastImpactIntensity = collided ? Math.min(1, impactSpeed / 30) : (state.lastImpactIntensity ?? 0) * Math.exp(-6 * dt);

  // Ground contact & vertical suspension / jumping
  const groundY = getGroundHeight(state.x, state.z);
  if (state.y > groundY + 0.04 || state.vy > 0.2) {
    state.grounded = false;
    state.vy -= 24 * dt;
    state.y += state.vy * dt;
    state.airTime += dt;
    if (state.y <= groundY) {
      state.y = groundY;
      if (Math.abs(state.vy) > 3.5) {
        landed = true;
        state.lastLandingImpact = Math.min(1, Math.abs(state.vy) / 14);
      }
      state.vy = 0;
      state.grounded = true;
      state.airTime = 0;
    }
  } else {
    state.y = groundY;
    state.vy = 0;
    state.grounded = true;
  }

  // Recompute speed and drift angle
  state.speedMs = Math.hypot(state.vx, state.vz);
  state.speedKmh = state.speedMs * 3.6;
  const distStep = Math.hypot(state.x - prevX, state.z - prevZ);
  state.distanceTraveledM += distStep;

  const slipAngleRad =
    state.speedMs > 4 ? Math.atan2(Math.abs(nextLat), Math.max(1.5, Math.abs(nextFwd))) : 0;
  state.driftAngleDeg = (slipAngleRad * 180) / Math.PI;

  const currentlyDrifting =
    state.grounded && state.speedKmh > 38 && state.driftAngleDeg >= 14 && state.driftAngleDeg <= 85;
  state.isDrifting = currentlyDrifting;

  if (currentlyDrifting) {
    const driftDir: -1 | 1 = nextLat >= 0 ? 1 : -1;
    if (
      state.lastDriftDir &&
      state.lastDriftDir !== driftDir &&
      state.speedKmh > 42 &&
      state.driftScoreCurrent >= 180
    ) {
      // Manji left-to-right drift transition bonus + nitrous kick!
      state.driftTransitions = (state.driftTransitions ?? 0) + 1;
      state.driftScoreCurrent += 250;
      state.nitrous = Math.min(1, state.nitrous + 0.045);
    }
    state.lastDriftDir = driftDir;
    const ptsPerSec = state.speedKmh * 11.5 * (state.driftAngleDeg / 26);
    state.driftScoreCurrent += ptsPerSec * dt;
    state.driftDistanceM += distStep;
    state.driftChainTimer = 2.8;
    const transBonus = Math.min(2, Math.floor((state.driftTransitions ?? 0) / 2));
    state.driftMultiplier = Math.min(8, 1 + Math.floor(state.driftScoreCurrent / 2100) + transBonus);
    state.tireTemp = Math.min(1, state.tireTemp + dt * 0.14 * surf.tempRate);
  } else {
    state.tireTemp += (0.58 * surf.tempRate - state.tireTemp) * Math.min(1, dt * 0.35);
    if (state.driftChainTimer > 0) {
      state.driftChainTimer -= dt;
      if (state.driftChainTimer <= 0) {
        if (state.driftScoreCurrent >= 250) {
          state.driftTotalScore += Math.round(state.driftScoreCurrent * state.driftMultiplier);
        }
        state.driftScoreCurrent = 0;
        state.driftMultiplier = 1;
        state.lastDriftDir = 0;
        state.driftTransitions = 0;
      }
    }
  }

  // Brake rotor glow heat builds under high-speed braking and cools naturally
  const brakeHeatTarget = state.braking ? Math.min(1, absFwd / 42) : 0;
  const brakeHeatRate = state.braking ? 3.2 : 0.85;
  state.brakeHeat = Math.max(
    0,
    Math.min(1, (state.brakeHeat ?? 0) + (brakeHeatTarget - (state.brakeHeat ?? 0)) * Math.min(1, dt * brakeHeatRate)),
  );

  // 4-corner surface-normal pitch & roll alignment from getGroundHeight(x, z)
  if (state.grounded) {
    const hw = spec.geometry.trackWidth * 0.5;
    const hl = spec.geometry.wheelbase * 0.5;
    const hFL = getGroundHeight(state.x + nFwdX * hl - nRightX * hw, state.z + nFwdZ * hl - nRightZ * hw);
    const hFR = getGroundHeight(state.x + nFwdX * hl + nRightX * hw, state.z + nFwdZ * hl + nRightZ * hw);
    const hRL = getGroundHeight(state.x - nFwdX * hl - nRightX * hw, state.z - nFwdZ * hl - nRightZ * hw);
    const hRR = getGroundHeight(state.x - nFwdX * hl + nRightX * hw, state.z - nFwdZ * hl + nRightZ * hw);
    const frontAvg = (hFL + hFR) * 0.5;
    const rearAvg = (hRL + hRR) * 0.5;
    const leftAvg = (hFL + hRL) * 0.5;
    const rightAvg = (hFR + hRR) * 0.5;
    const targetTerrPitch = Math.max(-0.32, Math.min(0.32, Math.atan2(frontAvg - rearAvg, Math.max(1.0, spec.geometry.wheelbase))));
    const targetTerrRoll = Math.max(-0.28, Math.min(0.28, Math.atan2(leftAvg - rightAvg, Math.max(0.8, spec.geometry.trackWidth))));
    state.terrainPitch = (state.terrainPitch ?? 0) + (targetTerrPitch - (state.terrainPitch ?? 0)) * Math.min(1, dt * 10);
    state.terrainRoll = (state.terrainRoll ?? 0) + (targetTerrRoll - (state.terrainRoll ?? 0)) * Math.min(1, dt * 10);
  } else {
    state.terrainPitch = (state.terrainPitch ?? 0) * Math.exp(-3.5 * dt);
    state.terrainRoll = (state.terrainRoll ?? 0) * Math.exp(-3.5 * dt);
  }

  // Per-wheel tire heat & progressive wear (outer tires heat faster during slides, rears during drift/burnout)
  if (!state.wheelTemps) state.wheelTemps = [0.45, 0.45, 0.45, 0.45];
  if (!state.wheelWear) state.wheelWear = [0, 0, 0, 0];
  const loadRight = nextLat < 0 ? 1.25 : 0.85;
  const loadLeft = nextLat > 0 ? 1.25 : 0.85;
  const heatLoads = [
    state.braking ? 1.2 * brakeBiasTune : loadLeft,
    state.braking ? 1.2 * brakeBiasTune : loadRight,
    (currentlyDrifting || state.burnout ? 1.45 : 0.95) * loadLeft,
    (currentlyDrifting || state.burnout ? 1.45 : 0.95) * loadRight,
  ];
  for (let wi = 0; wi < 4; wi++) {
    const wtTarget = Math.min(1, state.tireTemp * heatLoads[wi]);
    state.wheelTemps[wi] += (wtTarget - state.wheelTemps[wi]) * Math.min(1, dt * 1.4);
    const wearDelta =
      (currentlyDrifting ? 0.0042 : state.burnout ? 0.0055 : state.braking ? 0.0018 : 0.00025) *
      heatLoads[wi] *
      surf.tempRate *
      dt;
    state.wheelWear[wi] = Math.min(1, state.wheelWear[wi] + wearDelta);
  }

  // Body roll, pitch scaled by upgraded suspension + stiffness tuning slider
  const stiffnessFactor = Math.max(0.55, (1.12 - stats.handlingScore * 0.0048) / Math.max(0.7, suspStiffTune));
  const targetRoll = Math.max(
    -0.145,
    Math.min(0.145, (-nextLat * 0.0115 - input.steer * (state.speedKmh / 240) * 0.065) * stiffnessFactor),
  );
  const targetPitch = Math.max(-0.085, Math.min(0.085, accelFwd * 0.0026 * stiffnessFactor));
  state.suspensionRoll += (targetRoll - state.suspensionRoll) * Math.min(1, dt * 9);
  state.suspensionPitch += (targetPitch - state.suspensionPitch) * Math.min(1, dt * 8);

  if (spec.geometry.isBike) {
    const targetLean = Math.max(-0.56, Math.min(0.56, state.steerAngle * (0.45 + Math.min(0.85, state.speedKmh / 140)) + state.angularVel * 0.12));
    state.bikeLean = (state.bikeLean ?? 0) + (targetLean - (state.bikeLean ?? 0)) * Math.min(1, dt * 10);
    const wantsWheelie = state.grounded && input.throttle > 0.7 && (state.nitrousActive || (state.gear <= 2 && state.speedKmh < 120 && accelFwd > 14));
    const targetWheelie = wantsWheelie ? (state.nitrousActive ? 0.24 : 0.16) : 0;
    state.wheelieAngle = (state.wheelieAngle ?? 0) + (targetWheelie - (state.wheelieAngle ?? 0)) * Math.min(1, dt * 6.5);
  } else {
    state.bikeLean = 0;
    state.wheelieAngle = 0;
  }

  // Live telemetry values for HUD
  const rawLongG = accelFwd / 9.81;
  const rawLatG = (-nextLat * Math.abs(state.angularVel)) / 9.81;
  state.longG = Math.max(-2.5, Math.min(2.5, (state.longG ?? 0) + (rawLongG - (state.longG ?? 0)) * Math.min(1, dt * 10)));
  state.latG = Math.max(-2.5, Math.min(2.5, (state.latG ?? 0) + (rawLatG - (state.latG ?? 0)) * Math.min(1, dt * 10)));
  state.slipAngleDeg = state.driftAngleDeg;
  state.shiftLight = state.rpm / Math.max(1, h.redlineRpm) > 0.89 && state.gear >= 1 && state.gear < maxGears;

  state.wheelSpin += (nextFwd / Math.max(0.25, spec.geometry.wheelRadius)) * dt;
  state.burnout = input.throttle > 0.7 && state.speedKmh < 18;

  return { collided, impactSpeed, gearChanged, landed };
}

export function bankPendingDriftScore(state: VehiclePhysicsState): number {
  if (state.driftScoreCurrent > 0) {
    state.driftTotalScore += Math.round(state.driftScoreCurrent * state.driftMultiplier);
    state.driftScoreCurrent = 0;
    state.driftMultiplier = 1;
    state.driftChainTimer = 0;
    state.lastDriftDir = 0;
    state.driftTransitions = 0;
  }
  return state.driftTotalScore;
}

export function createInitialDragState(): DragState {
  return {
    phase: 'staging',
    treeStage: 0,
    timer: 0,
    launchTime: 0,
    reactionTimeMs: null,
    foulStart: false,
    opponentProgress: 0,
    playerProgress: 0,
    finishTime: null,
    opponentFinishTime: null,
    tractionLoss: 0,
    perfectLaunch: false,
  };
}

export function stepDragRace(
  drag: DragState,
  dt: number,
  throttle: number,
  rpmNorm: number,
  playerDistM: number,
  opponentTimeSec: number,
  trackLengthM = 402.3,
): DragState {
  const next = { ...drag };
  next.timer += dt;

  if (next.phase === 'staging') {
    if (next.timer >= 1.1) {
      next.phase = 'countdown';
      next.timer = 0;
      next.treeStage = 0;
    }
  } else if (next.phase === 'countdown') {
    if (next.timer < 0.7) next.treeStage = 0;
    else if (next.timer < 1.4) next.treeStage = 1;
    else if (next.timer < 2.1) next.treeStage = 2;
    else {
      next.treeStage = 3; // GREEN!
      next.phase = 'launched';
      next.launchTime = next.timer;
    }
    if (next.timer > 0.5 && next.timer < 2.05 && throttle > 0.88 && rpmNorm > 0.92) {
      // Very slight staged wheelspin allowed; only foul if already moving (handled by caller)
    }
  } else if (next.phase === 'launched') {
    if (next.reactionTimeMs === null && throttle > 0.35) {
      next.reactionTimeMs = Math.max(40, Math.round((next.timer - next.launchTime) * 1000));
      next.perfectLaunch = next.reactionTimeMs <= 260 && rpmNorm >= 0.45 && rpmNorm <= 0.86;
      if (rpmNorm > 0.9) next.tractionLoss = 0.65;
    }
    next.tractionLoss = Math.max(0, next.tractionLoss - dt * 0.85);
    const raceElapsed = next.timer - next.launchTime;
    next.playerProgress = Math.max(0, Math.min(1, playerDistM / trackLengthM));
    next.opponentProgress = Math.max(0, Math.min(1, raceElapsed / opponentTimeSec));

    if (next.opponentProgress >= 1 && next.opponentFinishTime === null) {
      next.opponentFinishTime = opponentTimeSec;
    }
    if (next.playerProgress >= 1 && next.finishTime === null) {
      next.finishTime = raceElapsed;
      next.phase = 'finished';
    }
  }

  return next;
}
