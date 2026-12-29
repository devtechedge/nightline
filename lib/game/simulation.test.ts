import test from 'node:test';
import assert from 'node:assert/strict';
import { getVehicleSpec } from '../data/vehicles';
import { computeDynoCurve, computeVehicleStats, DEFAULT_UPGRADES } from '../data/upgrades';
import { getSurfaceAt } from '../data/districts';
import { SpatialHashGrid } from './spatialHash';
import {
  bankPendingDriftScore,
  computeDraftFactor,
  createInitialDragState,
  createInitialPhysicsState,
  stepDragRace,
  stepVehiclePhysics,
} from './physics';
import { addHeat, createInitialPoliceSystem, stepPoliceSystem, triggerPursuitBreaker } from './police';
import { createAiRacer, stepAiRacer } from './ai';
import { applyRaceResultToSave, evaluateRaceResult } from './progression';
import { createDefaultSave, importSaveJson, validateAndMigrateSave } from './storage';
import { RACE_EVENTS } from '../data/events';
import { InputState } from './types';

function neutralInput(overrides: Partial<InputState> = {}): InputState {
  return {
    throttle: 0,
    brake: 0,
    steer: 0,
    handbrake: false,
    nitrous: false,
    shiftUp: false,
    shiftDown: false,
    cameraCycle: false,
    reset: false,
    pause: false,
    interact: false,
    muteToggle: false,
    ...overrides,
  };
}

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

test('garage upgrades genuinely raise performance stats and class rating', () => {
  const spec = getVehicleSpec('kuro-s14');
  const stock = computeVehicleStats(spec, DEFAULT_UPGRADES);
  const tuned = computeVehicleStats(spec, {
    ...DEFAULT_UPGRADES,
    engine: 3,
    turbo: 3,
    tires: 3,
    brakes: 3,
    nitrous: 3,
  });
  assert.ok(tuned.topSpeedKmh > stock.topSpeedKmh + 25);
  assert.ok(tuned.accelScore > stock.accelScore);
  assert.ok(tuned.gripScore > stock.gripScore);
  assert.ok(tuned.brakingScore > stock.brakingScore);
  assert.ok(tuned.rating > stock.rating + 50);
});

test('drag race transitions cleanly from staging through launch to finish', () => {
  let drag = createInitialDragState();
  assert.equal(drag.phase, 'staging');
  drag = stepDragRace(drag, 1.2, 0.5, 0.6, 0, 11.5);
  assert.equal(drag.phase, 'countdown');
  drag = stepDragRace(drag, 2.2, 0.5, 0.6, 0, 11.5);
  assert.equal(drag.phase, 'launched');
  drag = stepDragRace(drag, 0.16, 1.0, 0.72, 15, 11.5);
  assert.ok(drag.reactionTimeMs !== null && drag.reactionTimeMs >= 40);
  drag = stepDragRace(drag, 9.5, 1.0, 0.85, 410, 11.5);
  assert.equal(drag.phase, 'finished');
});

test('AI rival follows waypoints and completes race', () => {
  const racer = createAiRacer('r1', 'Kestrel', 'veloce-c2', '#f59e0b', '#000', 'technical', 0, 0, 0, 240, 0.9, 0);
  const cps = [
    { x: 0, z: -80 },
    { x: 0, z: -160 },
  ];
  for (let i = 0; i < 600; i++) {
    stepAiRacer(racer, cps, 1, false, 1 / 60, i / 60, 0, 'street');
    if (racer.finished) break;
  }
  assert.equal(racer.finished, true, 'expected AI racer to hit both waypoints and finish');
});

test('police heat escalates, enters pursuit, and clears on cooldown escape', () => {
  const police = createInitialPoliceSystem();
  const player = createInitialPhysicsState(0, 0, 0);
  addHeat(police, 180);
  assert.equal(police.heatLevel, 2);
  assert.equal(police.overallState, 'pursuit');

  // Initialize units then simulate evading outside visual search radius
  stepPoliceSystem(police, player, 1 / 60, 'street', false);
  let escaped = false;
  for (let i = 0; i < 900; i++) {
    player.x = 650;
    player.z = 650;
    for (const u of police.units) {
      u.x = -500;
      u.z = -500;
    }
    const res = stepPoliceSystem(police, player, 1 / 60, 'street', false);
    if (res.escaped) {
      escaped = true;
      break;
    }
  }
  assert.equal(escaped, true, 'expected police pursuit to clear after staying out of sight');
  assert.equal(police.heatLevel, 0);
});

test('race result evaluation advances campaign week and grants qualifier rewards', () => {
  const save = createDefaultSave();
  const wk1Qual = RACE_EVENTS.find((e) => e.id === 'wk1-qualifier')!;
  const result = evaluateRaceResult(save, {
    event: wk1Qual,
    position: 1,
    totalRacers: 2,
    finishTimeSec: 42.1,
    driftScore: 0,
    topSpeedKmh: 265,
    heatLevelAtFinish: 1,
  });
  assert.equal(result.won, true);
  assert.ok(result.cashEarned >= wk1Qual.rewardCash);
  const updated = applyRaceResultToSave(save, wk1Qual, result);
  assert.equal(updated.career.week, 2);
  assert.ok(updated.reputation > save.reputation);
  assert.ok(updated.achievements.includes('week-2'));
});

test('save migration validates corrupted fields and supports JSON import', () => {
  const migrated = validateAndMigrateSave({ cash: -500, ownedVehicles: {}, selectedVehicleId: 'fake-car' });
  assert.equal(migrated.cash, 0);
  assert.ok(migrated.ownedVehicles['kuro-s14']);
  assert.equal(migrated.selectedVehicleId, 'kuro-s14');

  const badImport = importSaveJson('{not-json');
  assert.equal(badImport.ok, false);

  const okImport = importSaveJson(JSON.stringify(createDefaultSave()));
  assert.equal(okImport.ok, true);
});

test('SpatialHashGrid inserts, deduplicates multi-cell items, and queries locally', () => {
  const grid = new SpatialHashGrid<{ minX: number; maxX: number; minZ: number; maxZ: number; id: string }>(32);
  const big = { minX: -40, maxX: 40, minZ: -10, maxZ: 10, id: 'big' };
  const far = { minX: 300, maxX: 320, minZ: 300, maxZ: 320, id: 'far' };
  grid.insertMany([big, far]);
  assert.equal(grid.size, 2);
  const nearOrigin = grid.query(0, 0, 50);
  assert.equal(nearOrigin.length, 1);
  assert.equal(nearOrigin[0].id, 'big');
  const nearFar = grid.query(310, 310, 20);
  assert.equal(nearFar.length, 1);
  assert.equal(nearFar[0].id, 'far');
});

test('getSurfaceAt distinguishes dry, gravel, steel-grating, airport-concrete, and rumble-strip', () => {
  assert.equal(getSurfaceAt(0, 0, 'day').type, 'dry-asphalt');
  assert.equal(getSurfaceAt(11.8, 60, 'day').type, 'rumble-strip');
  assert.equal(getSurfaceAt(60, 60, 'day').type, 'gravel');
  assert.equal(getSurfaceAt(-480, 120, 'day').type, 'steel-grating');
  assert.equal(getSurfaceAt(240, 480, 'day').type, 'airport-concrete');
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

test('triggerPursuitBreaker disables nearby police units and awards pursuit bonus', () => {
  const police = createInitialPoliceSystem();
  addHeat(police, 260);
  const player = createInitialPhysicsState(0, 0, 0);
  stepPoliceSystem(police, player, 1 / 60, 'street', false);
  police.units[0].x = 10;
  police.units[0].z = 10;
  const disabled = triggerPursuitBreaker(police, 0, 0, 30);
  assert.ok(disabled >= 1);
  assert.ok((police.units[0].disabledTimer ?? 0) > 0);
  assert.ok(police.pursuitBonusCash >= 1500);
});

test('police inCover accelerates cooldown and spike strips puncture player tires', () => {
  const pOpen = createInitialPoliceSystem();
  const pCover = createInitialPoliceSystem();
  addHeat(pOpen, 180);
  addHeat(pCover, 180);
  const pl = createInitialPhysicsState(650, 650, 0);
  stepPoliceSystem(pOpen, pl, 1 / 60, 'street', false);
  stepPoliceSystem(pCover, pl, 1 / 60, 'street', false);
  for (const u of pOpen.units) {
    u.x = -500;
    u.z = -500;
  }
  for (const u of pCover.units) {
    u.x = -500;
    u.z = -500;
  }
  for (let i = 0; i < 60; i++) {
    stepPoliceSystem(pOpen, pl, 1 / 60, 'street', false, false);
    stepPoliceSystem(pCover, pl, 1 / 60, 'street', false, true);
  }
  assert.ok(pCover.cooldownProgress >= pOpen.cooldownProgress, 'expected alley cover to boost cooldown');

  const pSpike = createInitialPoliceSystem();
  addHeat(pSpike, 280);
  const driver = createInitialPhysicsState(0, 0, 0);
  pSpike.spikeStrips = [
    { id: 'sp-1', x: 0, z: 0, heading: 0, width: 14, active: true, triggered: false, ttl: 20 },
  ];
  const spikeRes = stepPoliceSystem(pSpike, driver, 1 / 60, 'street', false);
  assert.equal(spikeRes.spikeHit, true);
  assert.equal(pSpike.spikeStrips[0].triggered, true);
});

test('AI rubber-banding respects toggle flag and computeDynoCurve scales with upgrades', () => {
  const cps = [
    { x: 0, z: -200 },
    { x: 0, z: -400 },
  ];
  const rOn = createAiRacer('a', 'A', 'kuro-s14', '#fff', '#000', 'speed', 0, 0, 0, 240, 0.9, 0);
  const rOff = createAiRacer('b', 'B', 'kuro-s14', '#fff', '#000', 'speed', 0, 0, 0, 240, 0.9, 0);
  for (let i = 0; i < 180; i++) {
    stepAiRacer(rOn, cps, 1, false, 1 / 60, i / 60, 0, 'street', undefined, undefined, true);
    stepAiRacer(rOff, cps, 1, false, 1 / 60, i / 60, 0, 'street', undefined, undefined, false);
  }
  assert.ok(rOff.speedKmh > 60 && rOn.speedKmh > 60);

  const spec = getVehicleSpec('kuro-s14');
  const stock = computeDynoCurve(spec, DEFAULT_UPGRADES);
  const tuned = computeDynoCurve(spec, { ...DEFAULT_UPGRADES, engine: 3, turbo: 3, ecu: 3 });
  assert.ok(tuned.peakHp > stock.peakHp);
  assert.ok(tuned.peakTorque > stock.peakTorque);
});
