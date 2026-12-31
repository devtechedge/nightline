import test from "node:test";
import assert from "node:assert/strict";
import { ROAD_GRID_LINES } from "../../data/districts";
import { createInitialPhysicsState } from "../physics";
import { addHeat, createInitialPoliceSystem, hasLineOfSight, isPointInsideSpikeStripOBB, pickNextRoadGridWaypoint, segmentIntersectsAABB, stepPoliceSystem, triggerPursuitBreaker } from "../police";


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
