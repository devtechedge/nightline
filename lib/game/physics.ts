import {
  ComputedVehicleStats,
  DragState,
  InputState,
  VehiclePhysicsState,
  VehicleSpec,
  WeatherMode,
} from '@/lib/game/types';
import { getGroundHeight, getRoadFrictionMultiplier, WORLD_HALF_SIZE } from '@/lib/data/districts';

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
  };
}

function getTorqueCurve(rpmNorm: number): number {
  // Smooth realistic peak between 55% and 82% of redline with strong street-arcade low-end pull
  const x = Math.max(0, Math.min(1.05, rpmNorm));
  if (x < 0.25) return 0.72 + (x / 0.25) * 0.22;
  if (x < 0.75) return 0.94 + Math.sin(((x - 0.25) / 0.5) * Math.PI) * 0.14;
  return Math.max(0.68, 1.04 - (x - 0.75) * 1.15);
}

export interface PhysicsStepOptions {
  dt: number;
  spec: VehicleSpec;
  stats: ComputedVehicleStats;
  input: InputState;
  weather: WeatherMode;
  manualTransmission: boolean;
  colliders?: ColliderAABB[];
  disableMovement?: boolean;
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

  // Road friction & tire temperature curve (peak grip around 0.65)
  const surfaceFriction = getRoadFrictionMultiplier(state.x, state.z, weather);
  const tempPenalty = 1 - Math.abs(state.tireTemp - 0.65) * 0.12;
  const damageFactor = 1 - state.damage * 0.22;
  const effectiveGrip = stats.effectiveGrip * surfaceFriction * tempPenalty;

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
    const drainRate = (1 / Math.max(2.6, stats.effectiveNitrousCap / 24)) * dt;
    state.nitrous = Math.max(0, state.nitrous - drainRate);
  } else {
    // Passive regen scales with drifting and high speed
    const regen = (state.isDrifting ? 0.085 : 0.022) * dt;
    state.nitrous = Math.min(1, state.nitrous + regen);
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
      const gearBonus = state.gear === 1 ? 1.52 : state.gear === 2 ? 1.18 : 1.0;
      const topSpeedTaper = state.nitrousActive
        ? 1 - Math.max(0, (absFwd - maxSpeedMs * 1.15) / 28)
        : 1 - Math.max(0, (absFwd - maxSpeedMs * 0.9) / Math.max(8, maxSpeedMs * 0.22));
      accelFwd +=
        peakAccel * torqueFactor * turboMult * shiftCut * nitrousMult * gearBonus * input.throttle * Math.max(0.08, topSpeedTaper);
    }
  }

  state.braking = false;
  if (input.brake > 0.02) {
    if (forwardSpeed > 1.5) {
      state.braking = true;
      accelFwd -= 34 * stats.effectiveBrake * surfaceFriction * input.brake;
    } else {
      reversing = true;
      const revTaper = 1 - Math.max(0, (Math.abs(forwardSpeed) - 16) / 6);
      accelFwd -= 16 * input.brake * Math.max(0, revTaper);
    }
  }

  // Handbrake longitudinal drag
  if (input.handbrake && absFwd > 1.5) {
    accelFwd -= Math.sign(forwardSpeed) * 14 * surfaceFriction;
  }

  // Aerodynamic drag + rolling resistance
  const aeroDecel = stats.effectiveDrag * 0.0021 * forwardSpeed * Math.abs(forwardSpeed);
  const rollingRes = (input.throttle < 0.05 && !reversing ? 4.8 : 1.2) * Math.sign(forwardSpeed) * Math.min(1, absFwd);
  accelFwd -= aeroDecel + rollingRes;

  // Steering response depends on speed (gentle at rest, responsive mid-speed, controlled at top speed)
  const steerSpeedFactor = Math.max(0.42, 1 - (absFwd / Math.max(40, maxSpeedMs)) * 0.48);
  const maxSteerAngle = spec.geometry.isBike ? 0.52 : 0.46;
  const targetSteer = input.steer * maxSteerAngle * steerSpeedFactor;
  state.steerAngle += (targetSteer - state.steerAngle) * Math.min(1, dt * (input.steer !== 0 ? 11 : 14));

  // Handbrake and lateral grip / drift dynamics
  const speedRatioForTurn = Math.min(1, absFwd / 9);
  const directionSign = forwardSpeed >= -0.4 ? 1 : -1;
  const isSlipping =
    (input.handbrake && absFwd > 6) ||
    (Math.abs(lateralSpeed) > 2.4 && absFwd > 9) ||
    (Math.abs(input.steer) > 0.6 && absFwd > 16 && weather === 'heavy-rain');

  const yawScale = spec.geometry.isBike ? 2.65 : 2.25;
  const driftYawBonus = input.handbrake ? 1.55 : isSlipping ? 1.22 + h.oversteerBias * 0.45 : 1.0;
  const targetAngVel =
    input.steer * yawScale * steerSpeedFactor * driftYawBonus * speedRatioForTurn * directionSign;

  const yawResp = isSlipping ? 6.5 : 11.0;
  state.angularVel += (targetAngVel - state.angularVel) * Math.min(1, dt * yawResp);
  state.heading += state.angularVel * dt;

  // Transform velocity into new heading basis
  const nFwdX = -Math.sin(state.heading);
  const nFwdZ = -Math.cos(state.heading);
  const nRightX = Math.cos(state.heading);
  const nRightZ = -Math.sin(state.heading);

  let nextFwd = state.vx * nFwdX + state.vz * nFwdZ + accelFwd * dt;
  let nextLat = state.vx * nRightX + state.vz * nRightZ;

  // Apply lateral grip damping (low during handbrake/drift for expressive sliding & countersteer!)
  const baseLatDamp = effectiveGrip * 7.6;
  const driftDamp = input.handbrake
    ? 1.55 / h.driftSlipFactor
    : isSlipping
      ? 2.8 / h.driftSlipFactor
      : baseLatDamp;

  // Slight natural kick-out when initiating turn at high speed with handbrake
  if (input.handbrake && Math.abs(input.steer) > 0.25 && absFwd > 10) {
    nextLat -= input.steer * (3.2 + h.oversteerBias * 4) * dt;
  }

  nextLat *= Math.exp(-Math.max(1.2, driftDamp) * dt);

  // Soft speed cap
  const topCap = state.nitrousActive ? maxSpeedMs * 1.18 : maxSpeedMs * 1.03;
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

  // Building & barrier AABB collisions
  const radius = spec.geometry.isBike ? 0.7 : Math.max(1.15, spec.geometry.width * 0.62);
  if (opts.colliders && opts.colliders.length > 0) {
    for (let i = 0; i < opts.colliders.length; i++) {
      const box = opts.colliders[i];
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
          // Inside box fallback: push out along nearest axis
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
          // Tangential scraping damping
          state.vx *= 0.88;
          state.vz *= 0.88;
          collided = true;
          if (hitSpeed > 8) {
            state.damage = Math.min(1, state.damage + (hitSpeed - 8) * 0.006);
          }
        }
      }
    }
  }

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
    const ptsPerSec = state.speedKmh * 11 * (state.driftAngleDeg / 26);
    state.driftScoreCurrent += ptsPerSec * dt;
    state.driftDistanceM += distStep;
    state.driftChainTimer = 2.6;
    state.driftMultiplier = Math.min(5, 1 + Math.floor(state.driftScoreCurrent / 2200));
    state.tireTemp = Math.min(1, state.tireTemp + dt * 0.14);
  } else {
    state.tireTemp += (0.58 - state.tireTemp) * Math.min(1, dt * 0.35);
    if (state.driftChainTimer > 0) {
      state.driftChainTimer -= dt;
      if (state.driftChainTimer <= 0) {
        if (state.driftScoreCurrent >= 250) {
          state.driftTotalScore += Math.round(state.driftScoreCurrent * state.driftMultiplier);
        }
        state.driftScoreCurrent = 0;
        state.driftMultiplier = 1;
      }
    }
  }

  // Body roll & pitch for visual suspension articulation
  const targetRoll = Math.max(-0.14, Math.min(0.14, -nextLat * 0.011 - input.steer * (state.speedKmh / 240) * 0.06));
  const targetPitch = Math.max(-0.08, Math.min(0.08, accelFwd * 0.0024));
  state.suspensionRoll += (targetRoll - state.suspensionRoll) * Math.min(1, dt * 9);
  state.suspensionPitch += (targetPitch - state.suspensionPitch) * Math.min(1, dt * 8);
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
