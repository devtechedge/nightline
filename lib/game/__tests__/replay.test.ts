import test from "node:test";
import assert from "node:assert/strict";
import { interpolateReplayFrame, ReplayRecorder } from "../systems/ReplayRecorder";
import { computeGhostDeltaMs, deserializeGhostRun, sampleGhostAtTime, serializeGhostRun } from "../systems/GhostSystem";
import { decodeReplayFrames, encodeReplayFrames } from "../systems/replayDelta";
import { advanceTurfControl, decodeBuildShareCode, encodeBuildShareCode, TURF_CREWS } from "../turfControl";
import type { ReplayFrame } from "../types";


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

test('ReplayRecorder supports Director camera presets, frame stepping, and event markers', () => {
  const rec = new ReplayRecorder(60, 60);
  for (let i = 0; i < 40; i++) {
    rec.record(1 / 60, {
      t: i / 60,
      x: i,
      y: 0,
      z: 0,
      heading: 0,
      pitch: 0,
      roll: 0,
      steer: i === 25 ? 0.6 : 0,
      speedKmh: 120,
      nitrousActive: i === 5,
      braking: false,
      wheelSpin: i,
      bikeLean: 0,
      wheelieAngle: 0,
    });
  }
  assert.equal(rec.enter(), true);
  rec.setControl({ cameraPreset: 'trackside', progress: 0.25 });
  assert.equal(rec.cameraPreset, 'trackside');
  const before = Math.round(rec.cursor);
  rec.setControl({ step: 1 });
  assert.equal(rec.playing, false);
  assert.equal(Math.round(rec.cursor), before + 1);
  rec.setControl({ step: -1 });
  assert.equal(Math.round(rec.cursor), before);
  const hud = rec.getHudState();
  assert.ok(hud && Array.isArray(hud.markers) && hud.markers.length >= 1);
});

test('encodeReplayFrames and decodeReplayFrames round-trip quantized telemetry accurately', () => {
  const sample: ReplayFrame[] = Array.from({ length: 12 }, (_, i) => ({
    t: i / 60,
    x: i * 1.25,
    y: Math.sin(i * 0.2) * 0.5,
    z: -i * 2.5,
    heading: i * 0.05,
    pitch: 0,
    roll: 0,
    steer: 0,
    speedKmh: 100 + i * 3.5,
    nitrousActive: i % 3 === 0,
    braking: i === 10,
    wheelSpin: 0,
    bikeLean: 0,
    wheelieAngle: 0,
  }));
  const encoded = encodeReplayFrames(sample, 60);
  const decoded = decodeReplayFrames(encoded);
  assert.equal(decoded.length, sample.length);
  for (let i = 0; i < sample.length; i++) {
    assert.ok(Math.abs(decoded[i].t - sample[i].t) < 0.002);
    assert.ok(Math.abs(decoded[i].x - sample[i].x) < 0.02);
    assert.ok(Math.abs(decoded[i].y - sample[i].y) < 0.02);
    assert.ok(Math.abs(decoded[i].z - sample[i].z) < 0.02);
    assert.ok(Math.abs(decoded[i].heading - sample[i].heading) < 0.002);
    assert.ok(Math.abs(decoded[i].speedKmh - sample[i].speedKmh) < 0.2);
    assert.equal(decoded[i].nitrousActive, sample[i].nitrousActive);
    assert.equal(decoded[i].braking, sample[i].braking);
  }
  assert.throws(() => decodeReplayFrames('{"v":2,"data":[]}'));
});

test('advanceTurfControl tracks district takeover and build share codes round-trip safely', () => {
  assert.equal(TURF_CREWS.length, 5);
  const step1 = advanceTurfControl({}, 'downtown', 60);
  assert.equal(step1.takenOver, false);
  assert.equal(step1.next.downtown, 60);

  const step2 = advanceTurfControl(step1.next, 'downtown', 55);
  assert.equal(step2.takenOver, true);
  assert.equal(step2.next.downtown, 100);

  const step3 = advanceTurfControl(step2.next, 'downtown', 20);
  assert.equal(step3.takenOver, false);
  assert.equal(step3.next.downtown, 100);

  const code = encodeBuildShareCode({
    vehicleId: 'kuro-s14',
    upgrades: { engine: 3, turbo: 2, tires: 2, suspension: 2, brakes: 1, transmission: 2, nitrous: 3, weight: 1 },
  });
  const parsed = decodeBuildShareCode(code);
  assert.equal(parsed.v, 1);
  assert.equal(parsed.vehicleId, 'kuro-s14');
  assert.equal(parsed.upgrades.engine, 3);
  assert.throws(() => decodeBuildShareCode('{"v":1}'));
});

