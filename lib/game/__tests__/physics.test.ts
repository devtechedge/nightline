import test from "node:test";
import assert from "node:assert/strict";
import { getVehicleSpec } from "../../data/vehicles";
import { computeVehicleStats, DEFAULT_UPGRADES } from "../../data/upgrades";
import {
  applyCornerDamage,
  applyRigidBodyImpulse,
  bankPendingDriftScore,
  computeDraftFactor,
  computeHydroplaneFactor,
  createInitialPhysicsState,
  evaluatePacejkaTire,
  getAssistTuning,
  resolveOBBvsOBB,
  stepFourCornerSuspension,
  stepVehiclePhysics,
} from "../physics";
import { isPointInsidePropOBB } from "../systems/WorldActivitySystem";
import { neutralInput } from "./helpers";


test('vehicle accelerates, upshifts, and brakes properly', () => {
  const spec = getVehicleSpec('kuro-s14');
  const stats = computeVehicleStats(spec, DEFAULT_UPGRADES);
  const state = createInitialPhysicsState(0, 0, 0, spec);

  for (let i = 0; i < 240; i++) {
    stepVehiclePhysics(state, {
      dt: 1 / 60,
      spec,
      stats,
      input: neutralInput({ throttle: 1 }),
      weather: 'clear-night',
      manualTransmission: false,
    });
  }
  assert.ok(state.speedKmh > 110, `expected >110 km/h after 4s throttle, got ${state.speedKmh}`);
  assert.ok(state.gear >= 2, `expected gear >= 2, got ${state.gear}`);

  const peakSpeed = state.speedKmh;
  for (let i = 0; i < 120; i++) {
    stepVehiclePhysics(state, {
      dt: 1 / 60,
      spec,
      stats,
      input: neutralInput({ brake: 1 }),
      weather: 'clear-night',
      manualTransmission: false,
    });
  }
  assert.ok(state.speedKmh < peakSpeed * 0.4, `expected heavy braking slowdown, got ${state.speedKmh}`);
});

test('nitrous drains while boosting and increases speed over baseline', () => {
  const spec = getVehicleSpec('kuro-s14');
  const stats = computeVehicleStats(spec, DEFAULT_UPGRADES);
  const base = createInitialPhysicsState(0, 0, 0, spec);
  const boost = createInitialPhysicsState(0, 0, 0, spec);

  for (let i = 0; i < 180; i++) {
    stepVehiclePhysics(base, {
      dt: 1 / 60,
      spec,
      stats,
      input: neutralInput({ throttle: 1 }),
      weather: 'clear-night',
      manualTransmission: false,
    });
    stepVehiclePhysics(boost, {
      dt: 1 / 60,
      spec,
      stats,
      input: neutralInput({ throttle: 1, nitrous: true }),
      weather: 'clear-night',
      manualTransmission: false,
    });
  }
  assert.ok(boost.speedKmh > base.speedKmh + 12, 'expected nitrous car to outpace baseline');
  assert.ok(boost.nitrous < 0.9, 'expected nitrous bottle to drain');
});

test('handbrake initiates drift angle and banks drift score', () => {
  const spec = getVehicleSpec('arashi-rx');
  const stats = computeVehicleStats(spec, DEFAULT_UPGRADES);
  const state = createInitialPhysicsState(0, 0, 0, spec);

  // Build speed
  for (let i = 0; i < 140; i++) {
    stepVehiclePhysics(state, {
      dt: 1 / 60,
      spec,
      stats,
      input: neutralInput({ throttle: 1 }),
      weather: 'clear-night',
      manualTransmission: false,
    });
  }
  // Initiate drift turn
  let sawDrift = false;
  for (let i = 0; i < 90; i++) {
    stepVehiclePhysics(state, {
      dt: 1 / 60,
      spec,
      stats,
      input: neutralInput({ throttle: 1, steer: 1, handbrake: i < 45 }),
      weather: 'light-rain',
      manualTransmission: false,
    });
    if (state.isDrifting) sawDrift = true;
  }
  assert.equal(sawDrift, true, 'expected handbrake turn to trigger drift state');
  const banked = bankPendingDriftScore(state);
  assert.ok(banked > 100, `expected positive banked drift score, got ${banked}`);
});

test('building AABB collision pushes vehicle clear and applies damage at high speed', () => {
  const spec = getVehicleSpec('kuro-s14');
  const stats = computeVehicleStats(spec, DEFAULT_UPGRADES);
  const state = createInitialPhysicsState(0, 0, 0, spec);
  state.vz = -28; // heading straight north (-Z)
  state.vx = 0;

  const collider = { minX: -10, maxX: 10, minZ: -12, maxZ: -1.5 };
  const res = stepVehiclePhysics(state, {
    dt: 1 / 60,
    spec,
    stats,
    input: neutralInput({ throttle: 1 }),
    weather: 'clear-night',
    manualTransmission: false,
    colliders: [collider],
  });
  assert.equal(res.collided, true);
  assert.ok(state.z > collider.maxZ, 'expected car pushed outside building Z face');
  assert.ok(state.damage > 0, 'expected high-speed collision to apply vehicle damage');
});

test('computeDraftFactor boosts when tucked behind a lead car at speed', () => {
  const none = computeDraftFactor(0, 0, 0, 10, [{ x: 0, z: -14 }]);
  assert.equal(none, 0);
  const strong = computeDraftFactor(0, 0, 0, 45, [{ x: 0, z: -14 }]);
  assert.ok(strong > 0.7, `expected strong slipstream draft, got ${strong}`);
  const offAxis = computeDraftFactor(0, 0, 0, 45, [{ x: 12, z: -14 }]);
  assert.equal(offAxis, 0);
});

test('glancing collision induces spinTorque and motorcycle leans & wheelies', () => {
  const carSpec = getVehicleSpec('kuro-s14');
  const carStats = computeVehicleStats(carSpec, DEFAULT_UPGRADES);
  const car = createInitialPhysicsState(0, 0, 0, carSpec);
  car.vx = 18;
  car.vz = -22;
  const wall = { minX: 1.0, maxX: 8, minZ: -12, maxZ: 12 };
  const colRes = stepVehiclePhysics(car, {
    dt: 1 / 60,
    spec: carSpec,
    stats: carStats,
    input: neutralInput({ throttle: 1 }),
    weather: 'day',
    manualTransmission: false,
    colliders: [wall],
  });
  assert.equal(colRes.collided, true);
  assert.ok(Math.abs(car.spinTorque ?? 0) > 0, 'expected glancing collision spinTorque');

  const bikeSpec = getVehicleSpec('vortex-r9');
  const bikeStats = computeVehicleStats(bikeSpec, DEFAULT_UPGRADES);
  const bike = createInitialPhysicsState(0, 0, 0, bikeSpec);
  for (let i = 0; i < 60; i++) {
    stepVehiclePhysics(bike, {
      dt: 1 / 60,
      spec: bikeSpec,
      stats: bikeStats,
      input: neutralInput({ throttle: 1, steer: 0.9, nitrous: true }),
      weather: 'day',
      manualTransmission: false,
    });
  }
  assert.ok(Math.abs(bike.bikeLean ?? 0) > 0.05, `expected motorcycle lean, got ${bike.bikeLean}`);
  assert.ok((bike.wheelieAngle ?? 0) > 0.01, `expected motorcycle launch/NOS wheelie, got ${bike.wheelieAngle}`);
});

test('brakeHeat rises during hard high-speed braking and cools off brakes', () => {
  const spec = getVehicleSpec('kuro-s14');
  const stats = computeVehicleStats(spec, DEFAULT_UPGRADES);
  const state = createInitialPhysicsState(0, 0, 0, spec);

  // Accelerate hard to speed
  for (let i = 0; i < 150; i++) {
    stepVehiclePhysics(state, {
      dt: 1 / 60,
      spec,
      stats,
      input: neutralInput({ throttle: 1 }),
      weather: 'day',
      manualTransmission: false,
    });
  }
  assert.equal(state.brakeHeat ?? 0, 0);

  // Slam brakes from high speed and capture peak rotor glow
  let peakHeat = 0;
  for (let i = 0; i < 90; i++) {
    stepVehiclePhysics(state, {
      dt: 1 / 60,
      spec,
      stats,
      input: neutralInput({ brake: 1 }),
      weather: 'day',
      manualTransmission: false,
    });
    peakHeat = Math.max(peakHeat, state.brakeHeat ?? 0);
  }
  assert.ok(peakHeat > 0.35, `expected brake rotors to glow hot under hard braking, got peak=${peakHeat}`);

  // Coast off brakes -> rotors cool down
  for (let i = 0; i < 180; i++) {
    stepVehiclePhysics(state, {
      dt: 1 / 60,
      spec,
      stats,
      input: neutralInput(),
      weather: 'day',
      manualTransmission: false,
    });
  }
  assert.ok((state.brakeHeat ?? 0) < peakHeat * 0.5, `expected brake rotors to cool off brakes, got ${state.brakeHeat}`);
});

test('manji drift chaining awards transition bonus and escalates drift multiplier', () => {
  const spec = getVehicleSpec('arashi-rx');
  const stats = computeVehicleStats(spec, DEFAULT_UPGRADES);
  const state = createInitialPhysicsState(0, 0, 0, spec);

  // Build speed
  for (let i = 0; i < 150; i++) {
    stepVehiclePhysics(state, {
      dt: 1 / 60,
      spec,
      stats,
      input: neutralInput({ throttle: 1 }),
      weather: 'light-rain',
      manualTransmission: false,
    });
  }

  // Drift hard right
  for (let i = 0; i < 55; i++) {
    stepVehiclePhysics(state, {
      dt: 1 / 60,
      spec,
      stats,
      input: neutralInput({ throttle: 1, steer: 1, handbrake: i < 20 }),
      weather: 'light-rain',
      manualTransmission: false,
    });
  }
  // Quickly transition left -> right to chain manji drift
  for (let i = 0; i < 75; i++) {
    stepVehiclePhysics(state, {
      dt: 1 / 60,
      spec,
      stats,
      input: neutralInput({ throttle: 1, steer: -1, handbrake: i < 20 }),
      weather: 'light-rain',
      manualTransmission: false,
    });
  }
  assert.ok(
    (state.driftTransitions ?? 0) >= 1 || state.driftScoreCurrent > 200,
    `expected manji transition or high chain score, got transitions=${state.driftTransitions}, score=${state.driftScoreCurrent}`,
  );
  bankPendingDriftScore(state);
  assert.equal(state.lastDriftDir, 0);
  assert.equal(state.driftTransitions, 0);
});

test('higher handlingScore stiffens suspension and reduces roll under cornering', () => {
  const spec = getVehicleSpec('kuro-s14');
  const softStats = { ...computeVehicleStats(spec, DEFAULT_UPGRADES), handlingScore: 20 };
  const stiffStats = { ...computeVehicleStats(spec, DEFAULT_UPGRADES), handlingScore: 95 };
  const soft = createInitialPhysicsState(0, 0, 0, spec);
  const stiff = createInitialPhysicsState(0, 0, 0, spec);

  for (let i = 0; i < 120; i++) {
    const inp = neutralInput({ throttle: 1, steer: i > 60 ? 1 : 0 });
    stepVehiclePhysics(soft, {
      dt: 1 / 60,
      spec,
      stats: softStats,
      input: inp,
      weather: 'day',
      manualTransmission: false,
    });
    stepVehiclePhysics(stiff, {
      dt: 1 / 60,
      spec,
      stats: stiffStats,
      input: inp,
      weather: 'day',
      manualTransmission: false,
    });
  }
  assert.ok(
    Math.abs(stiff.suspensionRoll) <= Math.abs(soft.suspensionRoll) + 0.002,
    `expected stiffer suspension roll (${stiff.suspensionRoll}) <= soft roll (${soft.suspensionRoll})`,
  );
});

test('getAssistTuning orders Arcade/Street/Sim-Lite and isPointInsidePropOBB respects rotation', () => {
  const arcade = getAssistTuning('arcade');
  const street = getAssistTuning('street');
  const sim = getAssistTuning('sim-lite');
  assert.ok(arcade.tcsGripScale > street.tcsGripScale && street.tcsGripScale > sim.tcsGripScale);
  assert.ok(arcade.driftAssistScale > street.driftAssistScale && street.driftAssistScale > sim.driftAssistScale);

  assert.equal(isPointInsidePropOBB(0, 5, 0, 0, 0, 4, 6), true);
  assert.equal(isPointInsidePropOBB(5, 0, 0, 0, 0, 4, 6), false);
  assert.equal(isPointInsidePropOBB(5, 0, 0, 0, Math.PI / 2, 4, 6), true);
  assert.equal(isPointInsidePropOBB(0, 5, 0, 0, Math.PI / 2, 4, 6), false);
});

test('tuning sliders trade top speed vs accel and NOS punch vs capacity', () => {
  const spec = getVehicleSpec('kuro-s14');
  const tallStats = computeVehicleStats(spec, DEFAULT_UPGRADES, { finalDrive: 0.86, downforce: 0.0, nosBurnRate: 0.72 });
  const shortStats = computeVehicleStats(spec, DEFAULT_UPGRADES, { finalDrive: 1.16, downforce: 1.0, nosBurnRate: 1.38 });
  assert.ok(tallStats.topSpeedKmh > shortStats.topSpeedKmh, 'taller final drive & low wing should increase top speed');
  assert.ok(shortStats.effectiveTorque > tallStats.effectiveTorque, 'shorter final drive should boost torque');
  assert.ok(shortStats.effectiveNitrousPower > tallStats.effectiveNitrousPower, 'higher NOS burn rate boosts punch');
  assert.ok(tallStats.effectiveNitrousCap > shortStats.effectiveNitrousCap, 'lower NOS burn rate extends capacity');
});

test('spike blowout induces asymmetric pull and per-wheel wear accumulates on drift', () => {
  const spec = getVehicleSpec('arashi-rx');
  const stats = computeVehicleStats(spec, DEFAULT_UPGRADES);
  const state = createInitialPhysicsState(0, 0, 0, spec);
  state.tirePunctureTimer = 4.0;
  state.vz = -35;
  for (let i = 0; i < 60; i++) {
    stepVehiclePhysics(state, {
      dt: 1 / 60,
      spec,
      stats,
      input: neutralInput({ throttle: 1 }),
      weather: 'day',
      manualTransmission: false,
    });
  }
  assert.ok(state.puncturedSide === 1 || state.puncturedSide === -1, 'expected puncturedSide to latch');
  assert.ok(Math.abs(state.heading) > 0.01, 'expected asymmetric blowout yaw pull');
  assert.ok(state.speedKmh < 120, `expected rim-scrape speed cap under puncture, got ${state.speedKmh}`);
  assert.ok((state.wheelWear?.[2] ?? 0) > 0, 'expected rear wheel wear to accumulate');
  assert.ok(typeof state.terrainPitch === 'number' && Number.isFinite(state.terrainPitch));
});

test('Pacejka tire solver obeys friction ellipse, load sensitivity, and hydroplaning', () => {
  const dry = evaluatePacejkaTire({
    slipAngleRad: 0.14,
    slipRatio: 0,
    normalLoadNorm: 0.25,
    surfaceFriction: 1.0,
    surfaceType: 'dry-asphalt',
    weather: 'day',
    speedMs: 40,
    tempNorm: 0.65,
    wearNorm: 0,
    tirePressureTune: 1.0,
  });
  const combined = evaluatePacejkaTire({
    slipAngleRad: 0.14,
    slipRatio: 0.35,
    normalLoadNorm: 0.25,
    surfaceFriction: 1.0,
    surfaceType: 'dry-asphalt',
    weather: 'day',
    speedMs: 40,
    tempNorm: 0.65,
    wearNorm: 0,
    tirePressureTune: 1.0,
  });
  assert.ok(Math.abs(dry.fyNorm) > Math.abs(combined.fyNorm), 'combined braking/power slip should trim lateral force');
  assert.ok(Math.abs(dry.selfAlignTorque) > 0, 'expected non-zero self-aligning torque under slip');

  const dryHydro = computeHydroplaneFactor('dry-asphalt', 'day', 55, 0.2);
  const puddleHydro = computeHydroplaneFactor('puddle', 'heavy-rain', 55, 0.6);
  assert.equal(dryHydro, 1.0);
  assert.ok(puddleHydro < 0.75, `expected puddle hydroplaning grip loss, got ${puddleHydro}`);
});

test('4-corner suspension normalizes Fz loads and shifts weight forward under braking', () => {
  const spec = getVehicleSpec('kuro-s14');
  const brakeOut = stepFourCornerSuspension({
    x: 0,
    z: 0,
    heading: 0,
    grounded: true,
    latAccel: 0,
    longAccel: -12,
    steerInput: 0,
    speedKmh: 120,
    handlingScore: 60,
    suspStiffTune: 1.0,
    prevCompression: [0.065, 0.065, 0.065, 0.065],
    prevTerrainPitch: 0,
    prevTerrainRoll: 0,
    prevBodyPitch: 0,
    prevBodyRoll: 0,
    dt: 1 / 60,
    spec,
  });
  const sum = brakeOut.loads[0] + brakeOut.loads[1] + brakeOut.loads[2] + brakeOut.loads[3];
  assert.ok(Math.abs(sum - 1.0) < 0.001, `expected corner loads sum ~1.0, got ${sum}`);
  assert.ok(brakeOut.loads[0] + brakeOut.loads[1] > brakeOut.loads[2] + brakeOut.loads[3], 'braking should load front axle');
});

test('SAT OBB impulse conserves linear momentum and assigns localized corner damage', () => {
  const m = resolveOBBvsOBB(
    { cx: 0, cz: 0, heading: 0, halfWidth: 1.0, halfLength: 2.2 },
    { cx: 1.6, cz: 0, heading: 0, halfWidth: 1.0, halfLength: 2.2 },
  );
  assert.equal(m.collided, true);
  assert.ok(m.penetration > 0.3);

  const va = { vx: 18, vz: 0, mass: 1400 };
  const vb = { vx: -6, vz: 0, mass: 1800 };
  const pBefore = va.vx * va.mass + vb.vx * vb.mass;
  const imp = applyRigidBodyImpulse({ va, vb, manifold: { ...m, nx: -1, nz: 0 }, restitution: 0.4, friction: 0.1 });
  const pAfter = (va.vx + imp.dvAx) * va.mass + (vb.vx + imp.dvBx) * vb.mass;
  assert.ok(Math.abs(pBefore - pAfter) < 1e-4, `expected momentum conservation: ${pBefore} vs ${pAfter}`);

  const spec = getVehicleSpec('kuro-s14');
  const car = createInitialPhysicsState(0, 0, 0, spec);
  applyCornerDamage(car, -0.45, 0.9, 28); // hit on front-right? dotFwd = -0.9 (front), dotRight = -0.45 (right)
  assert.ok((car.cornerDamage?.front ?? 0) > 0.1, 'expected front corner damage');
  assert.ok((car.radiatorLeak ?? 0) > 0, 'expected radiator leak on heavy front impact');
  assert.ok((car.alignmentPull ?? 0) !== 0, 'expected bent steering alignment pull');
});


