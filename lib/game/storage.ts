import { DistrictId, GameSettings, OwnedVehicleState, SaveDataV1, WorldProgress } from '@/lib/game/types';
import { getVehicleSpec, VEHICLES } from '@/lib/data/vehicles';
import { createDefaultCustomization, DEFAULT_TUNING, DEFAULT_UPGRADES, normalizeTuning } from '@/lib/data/upgrades';
import { createDefaultDailyChallengeState } from '@/lib/game/dailyChallenge';

export const SAVE_STORAGE_KEY = 'nightline_vesper_city_save_v1';

export const DEFAULT_SETTINGS: GameSettings = {
  masterVolume: 0.72,
  engineVolume: 0.65,
  effectsVolume: 0.75,
  musicVolume: 0.4,
  muted: false,
  quality: 'balanced',
  weather: 'day',
  difficulty: 'street',
  assistPreset: 'street',
  manualTransmission: false,
  speedUnit: 'kmh',
  showMinimap: true,
  showDevDiagnostics: false,
  mobileControlsMode: 'auto',
  cameraShakeScale: 1.0,
  hudDensity: 'standard',
  rubberBanding: true,
  radioEnabled: true,
  aiRadioEnabled: false,
  dynamicTimeCycle: false,
  keyBindings: {
    throttle: 'KeyW',
    brake: 'KeyS',
    left: 'KeyA',
    right: 'KeyD',
    handbrake: 'Space',
    nitrous: 'ShiftLeft',
    camera: 'KeyC',
    reset: 'KeyR',
  },
};

export function createInitialOwnedVehicle(vehicleId: string): OwnedVehicleState {
  const spec = getVehicleSpec(vehicleId);
  return {
    vehicleId: spec.id,
    upgrades: { ...DEFAULT_UPGRADES },
    customization: createDefaultCustomization(spec),
    tuning: { ...DEFAULT_TUNING },
    wins: 0,
    distanceKm: 0,
  };
}

export function createDefaultWorldProgress(): WorldProgress {
  return {
    clearedTrapIds: [],
    clearedDriftZoneIds: [],
    smashedBillboardIds: [],
    jumpedRampIds: [],
    discoveredDistrictIds: ['downtown'],
  };
}

export function createDefaultSave(): SaveDataV1 {
  const starterId = VEHICLES[0].id;
  return {
    version: 1,
    playerName: 'Nightline Driver',
    cash: 12000,
    reputation: 100,
    selectedVehicleId: starterId,
    ownedVehicles: {
      [starterId]: createInitialOwnedVehicle(starterId),
    },
    career: {
      week: 1,
      timeOfDay: 'day',
      dayCashEarned: 0,
      nightRepEarned: 0,
      completedEventIds: [],
      defeatedRivalIds: [],
      championshipWon: false,
    },
    achievements: [],
    stats: {
      totalRaces: 0,
      totalWins: 0,
      totalDistanceKm: 0,
      topSpeedKmh: 0,
      bestDriftScore: 0,
      bestDragTime: null,
      pursuitsEscaped: 0,
      timesBusted: 0,
      extractionsCompleted: 0,
      totalCashEarned: 12000,
    },
    settings: { ...DEFAULT_SETTINGS, keyBindings: { ...DEFAULT_SETTINGS.keyBindings } },
    worldProgress: createDefaultWorldProgress(),
    dailyChallenge: createDefaultDailyChallengeState(),
    savedAt: new Date().toISOString(),
  };
}

export function validateAndMigrateSave(raw: unknown): SaveDataV1 {
  const base = createDefaultSave();
  if (!raw || typeof raw !== 'object') return base;
  const obj = raw as Partial<SaveDataV1> & Record<string, unknown>;

  const cash = typeof obj.cash === 'number' && Number.isFinite(obj.cash) ? Math.max(0, Math.round(obj.cash)) : base.cash;
  const reputation =
    typeof obj.reputation === 'number' && Number.isFinite(obj.reputation)
      ? Math.max(0, Math.round(obj.reputation))
      : base.reputation;

  const ownedVehicles: Record<string, OwnedVehicleState> = {};
  if (obj.ownedVehicles && typeof obj.ownedVehicles === 'object') {
    for (const [id, entry] of Object.entries(obj.ownedVehicles as Record<string, unknown>)) {
      const spec = VEHICLES.find((v) => v.id === id);
      if (!spec || !entry || typeof entry !== 'object') continue;
      const e = entry as Partial<OwnedVehicleState>;
      const def = createInitialOwnedVehicle(id);
      ownedVehicles[id] = {
        vehicleId: id,
        upgrades: {
          ...def.upgrades,
          ...(e.upgrades && typeof e.upgrades === 'object' ? e.upgrades : {}),
        },
        customization: {
          ...def.customization,
          ...(e.customization && typeof e.customization === 'object' ? e.customization : {}),
          decals: Array.isArray(e.customization?.decals) ? e.customization.decals.slice(0, 12) : [],
        },
        tuning: normalizeTuning(e.tuning),
        wins: typeof e.wins === 'number' ? Math.max(0, e.wins) : 0,
        distanceKm: typeof e.distanceKm === 'number' ? Math.max(0, e.distanceKm) : 0,
      };
    }
  }
  if (Object.keys(ownedVehicles).length === 0) {
    ownedVehicles[base.selectedVehicleId] = createInitialOwnedVehicle(base.selectedVehicleId);
  }

  const selectedVehicleId =
    typeof obj.selectedVehicleId === 'string' && ownedVehicles[obj.selectedVehicleId]
      ? obj.selectedVehicleId
      : Object.keys(ownedVehicles)[0];

  const careerObj = (obj.career ?? {}) as Partial<SaveDataV1['career']>;
  const statsObj = (obj.stats ?? {}) as Partial<SaveDataV1['stats']>;
  const settingsObj = (obj.settings ?? {}) as Partial<GameSettings>;

  return {
    version: 1,
    playerName:
      typeof obj.playerName === 'string' && obj.playerName.trim().length > 0
        ? obj.playerName.trim().slice(0, 28)
        : base.playerName,
    cash,
    reputation,
    selectedVehicleId,
    ownedVehicles,
    career: {
      week:
        typeof careerObj.week === 'number'
          ? Math.min(4, Math.max(1, Math.round(careerObj.week)))
          : 1,
      timeOfDay: careerObj.timeOfDay === 'day' ? 'day' : 'night',
      dayCashEarned: typeof careerObj.dayCashEarned === 'number' ? Math.max(0, careerObj.dayCashEarned) : 0,
      nightRepEarned: typeof careerObj.nightRepEarned === 'number' ? Math.max(0, careerObj.nightRepEarned) : 0,
      completedEventIds: Array.isArray(careerObj.completedEventIds)
        ? careerObj.completedEventIds.filter((s): s is string => typeof s === 'string')
        : [],
      defeatedRivalIds: Array.isArray(careerObj.defeatedRivalIds)
        ? careerObj.defeatedRivalIds.filter((s): s is string => typeof s === 'string')
        : [],
      championshipWon: Boolean(careerObj.championshipWon),
    },
    achievements: Array.isArray(obj.achievements)
      ? obj.achievements.filter((s): s is string => typeof s === 'string')
      : [],
    stats: {
      ...base.stats,
      ...statsObj,
    },
    settings: {
      ...DEFAULT_SETTINGS,
      ...settingsObj,
      assistPreset:
        settingsObj.assistPreset === 'arcade' ||
        settingsObj.assistPreset === 'street' ||
        settingsObj.assistPreset === 'sim-lite'
          ? settingsObj.assistPreset
          : 'street',
      keyBindings: {
        ...DEFAULT_SETTINGS.keyBindings,
        ...(settingsObj.keyBindings && typeof settingsObj.keyBindings === 'object'
          ? settingsObj.keyBindings
          : {}),
      },
    },
    worldProgress: (() => {
      const wp = (obj.worldProgress ?? {}) as Partial<WorldProgress>;
      const validDistricts = new Set<DistrictId>([
        'downtown',
        'harbor',
        'neon-quarter',
        'meridian-coast',
        'crown-heights',
        'airport',
      ]);
      const filterStr = (arr: unknown): string[] =>
        Array.isArray(arr) ? Array.from(new Set(arr.filter((s): s is string => typeof s === 'string'))) : [];
      const discovered: DistrictId[] = Array.isArray(wp.discoveredDistrictIds)
        ? Array.from(
            new Set(
              wp.discoveredDistrictIds.filter(
                (s): s is DistrictId => typeof s === 'string' && validDistricts.has(s as DistrictId),
              ),
            ),
          )
        : ['downtown'];
      return {
        clearedTrapIds: filterStr(wp.clearedTrapIds),
        clearedDriftZoneIds: filterStr(wp.clearedDriftZoneIds),
        smashedBillboardIds: filterStr(wp.smashedBillboardIds),
        jumpedRampIds: filterStr(wp.jumpedRampIds),
        discoveredDistrictIds: discovered.length > 0 ? discovered : ['downtown'],
      };
    })(),
    dailyChallenge: (() => {
      const dc = obj.dailyChallenge as Partial<NonNullable<SaveDataV1['dailyChallenge']>> | undefined;
      if (!dc || typeof dc !== 'object') return createDefaultDailyChallengeState();
      return {
        streak: typeof dc.streak === 'number' && Number.isFinite(dc.streak) ? Math.max(0, Math.round(dc.streak)) : 0,
        bestStreak:
          typeof dc.bestStreak === 'number' && Number.isFinite(dc.bestStreak)
            ? Math.max(0, Math.round(dc.bestStreak))
            : 0,
        lastCompletedDate: typeof dc.lastCompletedDate === 'string' ? dc.lastCompletedDate : null,
        history: dc.history && typeof dc.history === 'object' ? { ...dc.history } : {},
      };
    })(),
    savedAt: typeof obj.savedAt === 'string' ? obj.savedAt : new Date().toISOString(),
  };
}

export function loadSave(): SaveDataV1 {
  if (typeof window === 'undefined') return createDefaultSave();
  try {
    const raw = window.localStorage.getItem(SAVE_STORAGE_KEY);
    if (!raw) return createDefaultSave();
    const migrated = validateAndMigrateSave(JSON.parse(raw));
    // One-time upgrade so returning users from the old night-only build start in bright sunny day mode
    if (!window.localStorage.getItem('nightline_day_default_v2')) {
      migrated.settings.weather = 'day';
      migrated.career.timeOfDay = 'day';
      window.localStorage.setItem('nightline_day_default_v2', '1');
      persistSave(migrated);
    }
    return migrated;
  } catch {
    return createDefaultSave();
  }
}

export function persistSave(save: SaveDataV1): void {
  if (typeof window === 'undefined') return;
  try {
    const payload: SaveDataV1 = { ...save, savedAt: new Date().toISOString() };
    window.localStorage.setItem(SAVE_STORAGE_KEY, JSON.stringify(payload));
  } catch {
    // Ignore storage quota errors in constrained browsers
  }
}

export function exportSaveJson(save: SaveDataV1): string {
  return JSON.stringify(save, null, 2);
}

export function importSaveJson(jsonText: string): { ok: true; save: SaveDataV1 } | { ok: false; error: string } {
  try {
    const parsed = JSON.parse(jsonText);
    return { ok: true, save: validateAndMigrateSave(parsed) };
  } catch {
    return { ok: false, error: 'Invalid save JSON format.' };
  }
}
