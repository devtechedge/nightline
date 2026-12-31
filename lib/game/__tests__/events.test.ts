import test from "node:test";
import assert from "node:assert/strict";
import { createInitialDragState, stepDragRace } from "../physics";
import { applyRaceResultToSave, evaluateRaceResult } from "../progression";
import { createDefaultSave } from "../storage";
import { RACE_EVENTS } from "../../data/events";
import { createDragMachine, stepDragMachine } from "../systems/events/dragMachine";
import { createExtractionState, stepExtractionState } from "../systems/events/extractionMachine";
import { createDriftEventMachine, stepDriftEventMachine } from "../systems/events/driftEventMachine";
import { ROAD_GRID_LINES } from "../../data/districts";
import { evaluateDailyMedal, getDailyChallenge, updateDailyChallengeState } from "../dailyChallenge";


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

test('expanded career has >= 32 unique grid-aligned events and deterministic Daily Challenge tracks streaks', () => {
  assert.ok(RACE_EVENTS.length >= 32, `expected >= 32 events, got ${RACE_EVENTS.length}`);
  const ids = new Set(RACE_EVENTS.map((e) => e.id));
  assert.equal(ids.size, RACE_EVENTS.length, 'event ids must be unique');
  const grid = new Set<number>(ROAD_GRID_LINES);
  for (const ev of RACE_EVENTS) {
    for (const cp of ev.checkpoints) {
      assert.ok(grid.has(cp.x) && grid.has(cp.z), `checkpoint (${cp.x},${cp.z}) in ${ev.id} off grid`);
    }
  }

  const d1 = getDailyChallenge('2026-12-31');
  const d2 = getDailyChallenge('2026-12-31');
  assert.equal(d1.eventId, d2.eventId);
  assert.equal(d1.goldTarget, d2.goldTarget);
  assert.equal(d1.weather, d2.weather);

  const gold = evaluateDailyMedal(d1, {
    won: true,
    busted: false,
    finishTimeSec: Math.max(1, d1.goldTarget - 2),
    driftScore: d1.goldTarget + 5000,
    topSpeedKmh: d1.goldTarget + 20,
  });
  assert.equal(gold, 'gold');

  const s1 = updateDailyChallengeState(undefined, '2026-12-30', d1.eventId, 'silver', 40, 10000);
  assert.equal(s1.streak, 1);
  const s2 = updateDailyChallengeState(s1, '2026-12-31', d1.eventId, 'gold', 35, 25000);
  assert.equal(s2.streak, 2);
  assert.equal(s2.bestStreak, 2);
  const s3 = updateDailyChallengeState(s2, '2027-01-05', d1.eventId, 'bronze', 55, 10000);
  assert.equal(s3.streak, 1);
  assert.equal(s3.bestStreak, 2);
});
