import test from "node:test";
import assert from "node:assert/strict";
import { getVehicleSpec } from "../../data/vehicles";
import { computeVehicleStats, DEFAULT_UPGRADES } from "../../data/upgrades";
import { createDefaultSave, importSaveJson, validateAndMigrateSave } from "../storage";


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
  assert.equal(migrated.dailyChallenge?.streak, 0);
  assert.equal(migrated.dailyChallenge?.bestStreak, 0);
});
