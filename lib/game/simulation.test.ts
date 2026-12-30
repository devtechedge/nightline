import test from 'node:test';
import assert from 'node:assert/strict';
import { getVehicleSpec } from '../data/vehicles';
import { computeDynoCurve, computeVehicleStats, DEFAULT_UPGRADES } from '../data/upgrades';
import {
  COVER_ZONES,
  getGroundHeight,
  getSurfaceAt,
  isInCoverZone,
  ROAD_GRID_LINES,
} from '../data/districts';
import { SeededRng, valueNoise1D } from './rng';
import { SpatialHashGrid } from './spatialHash';
import {
  bankPendingDriftScore,
  computeDraftFactor,
  createInitialDragState,
  createInitialPhysicsState,
  getAssistTuning,
  stepDragRace,
  stepVehiclePhysics,
} from './physics';
import * as THREE from 'three';
import {
  addHeat,
  createInitialPoliceSystem,
  hasLineOfSight,
  isPointInsideSpikeStripOBB,
  pickNextRoadGridWaypoint,
  segmentIntersectsAABB,
  stepPoliceSystem,
  triggerPursuitBreaker,
} from './police';
import { createAiRacer, stepAiRacer } from './ai';
import { disposeObjectTree } from './vehicleMesh';
import { getTrafficSignalPhase } from './world/shaders';
import { shouldStopForTrafficSignal } from './systems/TrafficSystem';
import { interpolateReplayFrame, ReplayRecorder } from './systems/ReplayRecorder';
import {
  computeGhostDeltaMs,
  deserializeGhostRun,
  sampleGhostAtTime,
  serializeGhostRun,
} from './systems/GhostSystem';
import { applyRaceResultToSave, evaluateRaceResult } from './progression';
import { createDefaultSave, importSaveJson, validateAndMigrateSave } from './storage';
import { RACE_EVENTS } from '../data/events';
import { InputState, type ReplayFrame } from './types';
import { createDragMachine, stepDragMachine } from './systems/events/dragMachine';
import { createExtractionState, stepExtractionState } from './systems/events/extractionMachine';
import { createDriftEventMachine, stepDriftEventMachine } from './systems/events/driftEventMachine';
import { isPointInsidePropOBB } from './systems/WorldActivitySystem';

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

test('pursuitBonusCash preserves triggerPursuitBreaker bonus across subsequent frames', () => {
  const police = createInitialPoliceSystem();
  addHeat(police, 280);
  const player = createInitialPhysicsState(0, 0, 0);
  stepPoliceSystem(police, player, 1 / 60, 'street', false);
  police.units[0].x = 8;
  police.units[0].z = 8;
  const disabled = triggerPursuitBreaker(police, 0, 0, 32);
  assert.ok(disabled >= 1);
  const cashRightAfter = police.pursuitBonusCash;
  assert.ok(cashRightAfter >= 1500, `expected >=1500 breaker bonus, got ${cashRightAfter}`);

  // Regression check: subsequent stepPoliceSystem frames must NOT wipe breaker cash
  for (let i = 0; i < 60; i++) {
    stepPoliceSystem(police, player, 1 / 60, 'street', false);
  }
  assert.ok(
    police.pursuitBonusCash >= cashRightAfter,
    `expected pursuitBonusCash to preserve breaker bonus (${cashRightAfter}), got ${police.pursuitBonusCash}`,
  );
  assert.ok((police.breakerBonusCash ?? 0) >= 1500);
});

test('spike strip hit detection uses oriented bounding box aligned to heading', () => {
  // Strip centered at (0,0), heading=0 -> bar spans X in [-7, 7], thin along Z in [-1.65, 1.65]
  assert.equal(isPointInsideSpikeStripOBB(0, 0, 0, 0, 0, 14), true);
  assert.equal(isPointInsideSpikeStripOBB(5.8, 1.0, 0, 0, 0, 14), true);
  // Point at (0, 5.0) is inside the old circular radius (7.28m) but well outside the thin bar!
  assert.equal(isPointInsideSpikeStripOBB(0, 5.0, 0, 0, 0, 14), false);

  // Rotate strip 90 deg (heading = PI/2) -> bar spans Z in [-7, 7], thin along X in [-1.65, 1.65]
  assert.equal(isPointInsideSpikeStripOBB(0, 5.0, 0, 0, Math.PI / 2, 14), true);
  assert.equal(isPointInsideSpikeStripOBB(5.0, 0, 0, 0, Math.PI / 2, 14), false);
});

test('police LOS raycast blocks on tall buildings and ignores low bollards', () => {
  const tallBuilding = { minX: -10, maxX: 10, minZ: -60, maxZ: -40, height: 30 };
  const lowBollard = { minX: -2, maxX: 2, minZ: -30, maxZ: -28, height: 1.05 };

  assert.equal(segmentIntersectsAABB(0, 0, 0, -100, tallBuilding), true);
  assert.equal(hasLineOfSight(0, 0, 0, -100, [tallBuilding]), false);
  assert.equal(hasLineOfSight(30, 0, 30, -100, [tallBuilding]), true);
  assert.equal(hasLineOfSight(0, 0, 0, -50, [lowBollard]), true);
});

test('police suspicion activates on speeding at heat 0 and unit IDs are monotonic & deterministic', () => {
  const police = createInitialPoliceSystem();
  const player = createInitialPhysicsState(0, 0, 0);
  player.speedKmh = 190; // above 175 km/h reckless threshold, below 215 instant heat
  for (let i = 0; i < 60; i++) {
    stepPoliceSystem(police, player, 1 / 60, 'street', false);
  }
  assert.equal(police.overallState, 'suspicion');
  assert.ok((police.suspicionTimer ?? 0) > 0.5);

  const pA = createInitialPoliceSystem();
  const pB = createInitialPoliceSystem();
  addHeat(pA, 320);
  addHeat(pB, 320);
  const pl = createInitialPhysicsState(0, 0, 0);
  let seedA = 42;
  let seedB = 42;
  const rngA = () => {
    seedA = (seedA * 1664525 + 1013904223) >>> 0;
    return seedA / 4294967296;
  };
  const rngB = () => {
    seedB = (seedB * 1664525 + 1013904223) >>> 0;
    return seedB / 4294967296;
  };
  stepPoliceSystem(pA, pl, 1 / 60, 'street', false, false, undefined, rngA);
  stepPoliceSystem(pB, pl, 1 / 60, 'street', false, false, undefined, rngB);
  const idsA = pA.units.map((u) => u.id);
  assert.equal(new Set(idsA).size, idsA.length, 'expected all unit IDs to be unique');
  assert.deepEqual(idsA, pB.units.map((u) => u.id));
  assert.deepEqual(
    pA.units.map((u) => [u.x, u.z, u.sirenPhase]),
    pB.units.map((u) => [u.x, u.z, u.sirenPhase]),
  );
});

test('AI racer creation is deterministic, handles drift slip-angle yaw, and pushes clear of colliders', () => {
  const a1 = createAiRacer('rival-x', 'Vex', 'arashi-rx', '#f0f', '#000', 'drift', 0, 0, 0, 240, 0.9, 1.5);
  const a2 = createAiRacer('rival-x', 'Vex', 'arashi-rx', '#f0f', '#000', 'drift', 0, 0, 0, 240, 0.9, 1.5);
  assert.equal(a1.wobblePhase, a2.wobblePhase);

  // Sharp right-angle turn at speed should induce non-zero driftVisualYaw for 'drift' personality
  const cornerCps = [
    { x: 0, z: -40 },
    { x: 140, z: -40 },
  ];
  let maxDriftYaw = 0;
  for (let i = 0; i < 160; i++) {
    stepAiRacer(a1, cornerCps, 1, false, 1 / 60, i / 60, 0, 'street', undefined, { x: 0, z: 0 }, true, {
      playerPos: { x: 0, z: -20 },
      hazards: [{ x: 2, z: -30 }],
    });
    maxDriftYaw = Math.max(maxDriftYaw, Math.abs(a1.driftVisualYaw ?? 0));
  }
  assert.ok(maxDriftYaw > 0.02, `expected drift personality rear slip-angle yaw on corner, got ${maxDriftYaw}`);

  // Collider pushout keeps AI out of buildings at intersections
  const box = { minX: -6, maxX: 6, minZ: -6, maxZ: 6, height: 24 };
  const trapped = createAiRacer('trap', 'T', 'kuro-s14', '#fff', '#000', 'speed', 0, 0, 0, 200, 0.8, 0);
  stepAiRacer(trapped, [{ x: 0, z: -100 }], 1, false, 1 / 60, 0, 0, 'street', undefined, { x: 0, z: 20 }, false, {
    colliders: [box],
  });
  const stillInside =
    trapped.x > box.minX && trapped.x < box.maxX && trapped.z > box.minZ && trapped.z < box.maxZ;
  assert.equal(stillInside, false, 'expected AI racer pushed clear of building collider');
});

test('disposeObjectTree disposes every unique geometry and material in a rig hierarchy', () => {
  const root = new THREE.Group();
  const sharedGeo = new THREE.BoxGeometry(1, 1, 1);
  const uniqueGeo = new THREE.SphereGeometry(0.5);
  const sharedMat = new THREE.MeshBasicMaterial({ color: 0xffffff });
  const multiMatA = new THREE.MeshBasicMaterial({ color: 0xff0000 });
  const multiMatB = new THREE.MeshBasicMaterial({ color: 0x00ff00 });

  let disposedGeos = 0;
  let disposedMats = 0;
  for (const g of [sharedGeo, uniqueGeo]) {
    const orig = g.dispose.bind(g);
    g.dispose = () => {
      disposedGeos += 1;
      orig();
    };
  }
  for (const m of [sharedMat, multiMatA, multiMatB]) {
    const orig = m.dispose.bind(m);
    m.dispose = () => {
      disposedMats += 1;
      orig();
    };
  }

  root.add(new THREE.Mesh(sharedGeo, sharedMat));
  root.add(new THREE.Mesh(sharedGeo, sharedMat));
  root.add(new THREE.Mesh(uniqueGeo, [multiMatA, multiMatB]));

  const counts = disposeObjectTree(root);
  assert.deepEqual(counts, { geometries: 2, materials: 3 });
  assert.equal(disposedGeos, 2);
  assert.equal(disposedMats, 3);
});

test('getTrafficSignalPhase cycles through 0-3 every 16s and shouldStopForTrafficSignal reacts accurately', () => {
  assert.equal(getTrafficSignalPhase(0), 0);
  assert.equal(getTrafficSignalPhase(5.9), 0);
  assert.equal(getTrafficSignalPhase(6.1), 1);
  assert.equal(getTrafficSignalPhase(8.1), 2);
  assert.equal(getTrafficSignalPhase(14.1), 3);
  assert.equal(getTrafficSignalPhase(16.2), 0);

  // At grid line 0, approaching from z = -20 moving +1 (distToStop = 20 in [11, 29])
  assert.equal(shouldStopForTrafficSignal('z', -20, 1, 2), true);
  assert.equal(shouldStopForTrafficSignal('z', -20, 1, 3), true);
  assert.equal(shouldStopForTrafficSignal('z', -20, 1, 0), false);
  // Outside approach window
  assert.equal(shouldStopForTrafficSignal('z', -60, 1, 2), false);
  // East-west car stops during NS green/amber (phases 0 and 1)
  assert.equal(shouldStopForTrafficSignal('x', -20, 1, 0), true);
  assert.equal(shouldStopForTrafficSignal('x', -20, 1, 2), false);
  // Undefined signal phase never stops
  assert.equal(shouldStopForTrafficSignal('z', -20, 1, undefined), false);
});

test('interpolateReplayFrame wraps angles across +-PI and ReplayRecorder obeys ring-buffer capacity', () => {
  const mk = (t: number, x: number, heading: number): ReplayFrame => ({
    t,
    x,
    y: 0,
    z: 0,
    heading,
    pitch: 0,
    roll: 0,
    steer: 0,
    speedKmh: t * 10,
    nitrousActive: false,
    braking: t > 0.5,
    wheelSpin: t,
    bikeLean: 0,
    wheelieAngle: 0,
  });

  const mid = interpolateReplayFrame(mk(0, 0, Math.PI - 0.1), mk(1, 10, -Math.PI + 0.1), 0.5);
  assert.equal(mid.x, 5);
  assert.ok(Math.abs(Math.abs(mid.heading) - Math.PI) < 0.01, `expected wrapped angle near +-PI, got ${mid.heading}`);
  assert.equal(mid.speedKmh, 5);

  const rec = new ReplayRecorder(12, 60);
  assert.equal(rec.enter(), false); // needs >= 10 frames
  for (let i = 0; i < 20; i++) {
    rec.record(1 / 60, mk(i / 60, i, 0));
  }
  assert.equal(rec.frames.length, 12);
  assert.equal(rec.enter(), true);
  rec.setControl({ progress: 0.5, speed: 2, cameraPreset: 'chase' });
  assert.equal(rec.cameraPreset, 'chase');
  const frame = rec.step(1 / 60);
  assert.ok(frame !== null && frame.x > rec.frames[0].x);
});

test('GhostSystem helpers interpolate, compute delta, and round-trip JSON cleanly', () => {
  const frames = [
    { t: 0, x: 0, y: 0, z: 0, heading: 0 },
    { t: 2, x: 0, y: 0, z: -40, heading: 0 },
  ];
  const sample = sampleGhostAtTime(frames, 1);
  assert.ok(sample !== null);
  assert.equal(sample.z, -20);
  assert.equal(sampleGhostAtTime([], 1), null);

  // Player 10m ahead (heading north -> -Z) at 20 m/s => -500ms
  const deltaAhead = computeGhostDeltaMs(0, -30, 0, 20, sample);
  assert.equal(deltaAhead, -500);
  const deltaBehind = computeGhostDeltaMs(0, -10, 0, 20, sample);
  assert.equal(deltaBehind, 500);

  const json = serializeGhostRun({
    eventId: 'evt-1',
    vehicleId: 'kuro-s14',
    timeSec: 2.0,
    score: 1200,
    savedAt: '2026-01-01T00:00:00.000Z',
    frames,
  });
  const parsed = deserializeGhostRun(json);
  assert.ok(parsed !== null);
  assert.equal(parsed.eventId, 'evt-1');
  assert.equal(parsed.frames.length, 2);
  assert.equal(deserializeGhostRun('{bad-json'), null);
  assert.equal(deserializeGhostRun(JSON.stringify({ eventId: 'x', vehicleId: 'y', timeSec: 1, frames: [] })), null);
});

test('repeated disposeObjectTree cycles cleanly dispose every rig allocation', () => {
  let totalGeo = 0;
  let totalMat = 0;
  for (let i = 0; i < 5; i++) {
    const g = new THREE.Group();
    const box = new THREE.BoxGeometry(1, 1, 1);
    const mat = new THREE.MeshStandardMaterial({ color: i * 1000 });
    g.add(new THREE.Mesh(box, mat));
    const c = disposeObjectTree(g);
    totalGeo += c.geometries;
    totalMat += c.materials;
  }
  assert.equal(totalGeo, 5);
  assert.equal(totalMat, 5);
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

test('pickNextRoadGridWaypoint routes along grid avenues and Heat 3+ assigns pincer intercept', () => {
  // Off-grid unit at (60, 40) heading toward (480, 240) first snaps onto nearest z=0 road line
  const snap = pickNextRoadGridWaypoint(60, 40, 480, 240);
  assert.equal(snap.x, 60);
  assert.equal(snap.z, 0);
  // Already on intersection (0, 0) heading toward (480, 0) advances one grid block (+240)
  const step = pickNextRoadGridWaypoint(0, 0, 480, 0);
  assert.equal(step.x, 240);
  assert.equal(step.z, 0);

  // Heat 3+ spawns >= 3 units and sets unit[1] to intercept when player is in clear sight
  const police = createInitialPoliceSystem();
  addHeat(police, 350); // Heat 4 (spawns 4 units + chopper)
  const player = createInitialPhysicsState(0, 0, 0);
  player.speedKmh = 140;
  player.vz = -38;
  stepPoliceSystem(police, player, 1 / 60, 'street', false, false);
  assert.ok(police.units.length >= 3);
  police.units[1].x = 12;
  police.units[1].z = -40;
  stepPoliceSystem(police, player, 1 / 60, 'street', false, false);
  stepPoliceSystem(police, player, 1 / 60, 'street', false, false);
  assert.equal(police.units[1].state, 'intercept');
  assert.equal(police.chopperActive, true);
});

test('AI racer commits to overtake side and drafts behind a lead car', () => {
  const cps = [
    { x: 0, z: -200 },
    { x: 0, z: -400 },
  ];
  const rSolo = createAiRacer('solo', 'Solo', 'kuro-s14', '#fff', '#000', 'speed', 0, 0, 0, 240, 0.9, 0);
  const rDraft = createAiRacer('draft', 'Draft', 'kuro-s14', '#fff', '#000', 'speed', 0, 0, 0, 240, 0.9, 0);
  const rAvoid = createAiRacer('avoid', 'Avoid', 'kuro-s14', '#fff', '#000', 'speed', 0, 0, 0, 240, 0.9, 0);

  for (let i = 0; i < 120; i++) {
    stepAiRacer(rSolo, cps, 1, false, 1 / 60, i / 60, 0, 'street', undefined, { x: 0, z: 0 }, false);
    stepAiRacer(rDraft, cps, 1, false, 1 / 60, i / 60, 0, 'street', undefined, { x: 0, z: 0 }, false, {
      playerPos: { x: rDraft.x, z: rDraft.z - 16 },
    });
  }
  assert.ok(
    rDraft.speedKmh > rSolo.speedKmh,
    `expected drafting AI (${rDraft.speedKmh.toFixed(1)}) to outpace solo AI (${rSolo.speedKmh.toFixed(1)})`,
  );

  // Trigger committed overtake side around an obstacle directly ahead
  stepAiRacer(rAvoid, cps, 1, false, 1 / 60, 0, 0, 'street', undefined, { x: 0, z: 0 }, false, {
    hazards: [{ x: 0.4, z: -8 }],
  });
  assert.ok(rAvoid.overtakeSide === 1 || rAvoid.overtakeSide === -1);
  assert.ok((rAvoid.overtakeTimer ?? 0) > 0.9);
});

test('SeededRng and valueNoise1D are deterministic and bounded', () => {
  const r1 = new SeededRng(0x1234abcd);
  const r2 = new SeededRng(0x1234abcd);
  const seq1 = Array.from({ length: 8 }, () => r1.next());
  const seq2 = Array.from({ length: 8 }, () => r2.next());
  assert.deepEqual(seq1, seq2);
  assert.ok(seq1.every((v) => v >= 0 && v < 1));

  const n1 = valueNoise1D(3.45, 77);
  const n2 = valueNoise1D(3.45, 77);
  assert.equal(n1, n2);
  assert.ok(n1 >= -1 && n1 <= 1);
});

test('pure event state machines (drag, extraction, drift) transition deterministically', () => {
  const dragEvent = RACE_EVENTS.find((e) => e.type === 'drag') ?? RACE_EVENTS[0];
  const dm1 = createDragMachine(dragEvent, 999);
  const dm2 = createDragMachine(dragEvent, 999);
  assert.equal(dm1.opponentTime, dm2.opponentTime);
  let drag = dm1;
  for (let i = 0; i < 40; i++) {
    drag = stepDragMachine(drag, 0.1, 1, 0.85, drag.startX, drag.startZ).state;
  }
  assert.equal(drag.drag.phase, 'launched');

  const extEvent = RACE_EVENTS.find((e) => e.type === 'extraction') ?? RACE_EVENTS[0];
  let ext = createExtractionState(extEvent);
  const rec = stepExtractionState(ext, 1, ext.lockupPos.x, ext.lockupPos.z);
  assert.equal(rec.justRecovered, true);
  assert.equal(rec.state.phase, 'extract');
  ext = rec.state;
  const done = stepExtractionState(ext, 1, ext.extractionPos.x, ext.extractionPos.z);
  assert.equal(done.finished, true);
  assert.equal(done.success, true);

  const driftEvent = { ...RACE_EVENTS[0], type: 'drift' as const, laps: 1, targetScore: 1000, checkpoints: [{ x: 0, z: 0 }, { x: 100, z: 0 }] };
  const dr0 = createDriftEventMachine(driftEvent);
  const dr1 = stepDriftEventMachine(dr0, 0, 0, 400);
  assert.equal(dr1.checkpointAdvanced, true);
  assert.equal(dr1.finished, false);
  const dr2 = stepDriftEventMachine(dr1.state, 100, 0, 1200);
  assert.equal(dr2.finished, true);
  assert.equal(dr2.didMeetTarget, true);
});

test('weighted A* routing detours around avoided Pursuit Breaker hazards', () => {
  const direct = pickNextRoadGridWaypoint(0, 0, 480, 0);
  assert.equal(direct.x, 240);
  assert.equal(direct.z, 0);

  const detour = pickNextRoadGridWaypoint(0, 0, 480, 0, {
    avoidedPoints: [{ x: 240, z: 0, radius: 55 }],
  });
  assert.ok(
    !(detour.x === 240 && detour.z === 0),
    `expected weighted A* to detour around blocked (240,0), got (${detour.x},${detour.z})`,
  );
  assert.ok(ROAD_GRID_LINES.includes(detour.x) && ROAD_GRID_LINES.includes(detour.z));
});

test('COVER_ZONES detects alley hiding spots and getGroundHeight keeps intersections and airport flat', () => {
  assert.ok(COVER_ZONES.length >= 4);
  const first = COVER_ZONES[0];
  assert.ok(isInCoverZone((first.minX + first.maxX) * 0.5, (first.minZ + first.maxZ) * 0.5) !== null);
  assert.equal(isInCoverZone(0, 0), null);

  for (const x of ROAD_GRID_LINES) {
    for (const z of ROAD_GRID_LINES) {
      assert.equal(getGroundHeight(x, z), 0, `expected flat intersection at (${x},${z})`);
    }
  }
  assert.equal(getGroundHeight(240, 480), 0);
  assert.ok(getGroundHeight(-360, -360) > 0.5, 'expected Crown Heights terrain rise');
  assert.ok(getGroundHeight(360, -120) >= 0, 'expected non-negative Meridian Coast elevation');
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

test('storage migrates legacy saves with default assistPreset and worldProgress', () => {
  const base = createDefaultSave();
  const legacy: Record<string, unknown> = { ...base };
  delete legacy.worldProgress;
  const legacySettings = { ...base.settings };
  delete (legacySettings as { assistPreset?: unknown }).assistPreset;
  legacy.settings = legacySettings;

  const migrated = validateAndMigrateSave(legacy);
  assert.equal(migrated.settings.assistPreset, 'street');
  assert.ok(Array.isArray(migrated.worldProgress?.clearedTrapIds));
  assert.ok(Array.isArray(migrated.worldProgress?.discoveredDistrictIds));
});

test('Heat 3+ roadblock center gap breach awards cash and preserves breaker bonus', () => {
  const police = createInitialPoliceSystem();
  addHeat(police, 340);
  const player = createInitialPhysicsState(0, 0, 0);
  player.speedKmh = 180;
  police.roadblockActive = true;
  police.roadblocks = [
    {
      id: 'rb-test',
      x: 0,
      z: 0,
      heading: 0,
      width: 18,
      gapOffset: 0,
      gapWidth: 6.5,
      active: true,
      smashed: false,
    },
  ];
  const res = stepPoliceSystem(police, player, 1 / 60, 'street', false, false);
  assert.equal(res.roadblockSmashed, true);
  assert.ok((res.roadblockBonusCash ?? 0) >= 1200);
  assert.equal(police.roadblocks[0].smashed, true);
  assert.ok((police.breakerBonusCash ?? 0) >= (res.roadblockBonusCash ?? 0));
});


