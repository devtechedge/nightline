import test from "node:test";
import assert from "node:assert/strict";
import { getVehicleSpec } from "../../data/vehicles";
import { computeDynoCurve, DEFAULT_UPGRADES } from "../../data/upgrades";
import { createAiRacer, stepAiRacer } from "../ai";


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
