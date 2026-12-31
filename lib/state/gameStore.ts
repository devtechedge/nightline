'use client';

import { create } from 'zustand';
import {
  GameSettings,
  RaceEventDef,
  RaceResultSnapshot,
  SaveDataV1,
  ScreenId,
  TimeOfDay,
  TuningSettings,
  UpgradeSlot,
  VehicleCustomization,
  VinylDecal,
} from '@/lib/game/types';
import {
  createDefaultSave,
  createDefaultWorldProgress,
  createInitialOwnedVehicle,
  exportSaveJson,
  importSaveJson,
  loadSave,
  persistSave,
} from '@/lib/game/storage';
import { getVehicleSpec } from '@/lib/data/vehicles';
import { getUpgradeCost, normalizeTuning } from '@/lib/data/upgrades';
import { applyRaceResultToSave } from '@/lib/game/progression';
import { getEventById } from '@/lib/data/events';

interface GameStoreState {
  hydrated: boolean;
  save: SaveDataV1;
  screen: ScreenId;
  previousScreen: ScreenId;
  selectedEventId: string | null;
  lastResult: RaceResultSnapshot | null;
  toastMessage: string | null;
  toastTone: 'cyan' | 'amber' | 'emerald' | 'rose';
  hydrate: () => void;
  setScreen: (screen: ScreenId) => void;
  openBriefing: (eventId: string) => void;
  showToast: (message: string, tone?: 'cyan' | 'amber' | 'emerald' | 'rose') => void;
  clearToast: () => void;
  selectVehicle: (vehicleId: string) => void;
  buyVehicle: (vehicleId: string) => boolean;
  upgradeVehicle: (vehicleId: string, slot: UpgradeSlot) => boolean;
  updateCustomization: (vehicleId: string, partial: Partial<VehicleCustomization>) => void;
  updateTuning: (vehicleId: string, partial: Partial<TuningSettings>) => void;
  addDecal: (vehicleId: string, decal: VinylDecal) => void;
  updateDecal: (vehicleId: string, decalId: string, partial: Partial<VinylDecal>) => void;
  removeDecal: (vehicleId: string, decalId: string) => void;
  reorderDecal: (vehicleId: string, decalId: string, dir: -1 | 1) => void;
  replaceDecals: (vehicleId: string, decals: VinylDecal[]) => void;
  updateSettings: (partial: Partial<GameSettings>) => void;
  setTimeOfDay: (tod: TimeOfDay) => void;
  setPlayerName: (name: string) => void;
  recordRaceResult: (event: RaceEventDef, result: RaceResultSnapshot) => void;
  recordPursuitEscape: (bonusCash: number) => void;
  recordFreeRoamBust: (penaltyCash: number) => void;
  recordDistance: (deltaKm: number, topSpeed: number) => void;
  recordWorldBonus: (cash: number, label: string, rep?: number) => void;
  recordWorldProgress: (
    kind: 'trap' | 'drift' | 'billboard' | 'ramp' | 'district',
    id: string,
  ) => void;
  resetSave: () => void;
  exportSave: () => string;
  importSave: (json: string) => { ok: boolean; error?: string };
}

function updateAndPersist(
  set: (fn: (s: GameStoreState) => Partial<GameStoreState>) => void,
  updater: (save: SaveDataV1) => SaveDataV1,
): void {
  set((s) => {
    const next = updater(s.save);
    persistSave(next);
    return { save: next };
  });
}

export const useGameStore = create<GameStoreState>((set, get) => ({
  hydrated: false,
  save: createDefaultSave(),
  screen: 'title',
  previousScreen: 'title',
  selectedEventId: null,
  lastResult: null,
  toastMessage: null,
  toastTone: 'cyan',

  hydrate: () => {
    const loaded = loadSave();
    set({ save: loaded, hydrated: true });
  },

  setScreen: (screen) => {
    const prev = get().screen;
    set({ screen, previousScreen: prev === screen ? get().previousScreen : prev });
  },

  openBriefing: (eventId) => {
    const ev = getEventById(eventId);
    if (!ev) return;
    set({ selectedEventId: eventId, previousScreen: get().screen, screen: 'briefing' });
  },

  showToast: (toastMessage, toastTone = 'cyan') => {
    set({ toastMessage, toastTone });
  },

  clearToast: () => set({ toastMessage: null }),

  selectVehicle: (vehicleId) => {
    const { save } = get();
    if (!save.ownedVehicles[vehicleId]) return;
    updateAndPersist(set, (s) => ({ ...s, selectedVehicleId: vehicleId }));
    get().showToast(`Selected ${getVehicleSpec(vehicleId).name}`, 'cyan');
  },

  buyVehicle: (vehicleId) => {
    const { save } = get();
    if (save.ownedVehicles[vehicleId]) {
      get().selectVehicle(vehicleId);
      return true;
    }
    const spec = getVehicleSpec(vehicleId);
    if (save.reputation < spec.unlockRep) {
      get().showToast(`Need ${spec.unlockRep} Rep to unlock ${spec.name}.`, 'amber');
      return false;
    }
    if (save.cash < spec.price) {
      get().showToast(`Need $${spec.price.toLocaleString()} for ${spec.name}.`, 'rose');
      return false;
    }
    updateAndPersist(set, (s) => {
      const ownedVehicles = {
        ...s.ownedVehicles,
        [vehicleId]: createInitialOwnedVehicle(vehicleId),
      };
      const count = Object.keys(ownedVehicles).length;
      const achievements = [...s.achievements];
      if (count >= 3 && !achievements.includes('collector-3')) achievements.push('collector-3');
      if (count >= 6 && !achievements.includes('collector-6')) achievements.push('collector-6');
      return {
        ...s,
        cash: s.cash - spec.price,
        selectedVehicleId: vehicleId,
        ownedVehicles,
        achievements,
      };
    });
    get().showToast(`Purchased ${spec.name}!`, 'emerald');
    return true;
  },

  upgradeVehicle: (vehicleId, slot) => {
    const { save } = get();
    const owned = save.ownedVehicles[vehicleId];
    if (!owned) return false;
    const currentLvl = owned.upgrades[slot];
    if (currentLvl >= 3) return false;
    const cost = getUpgradeCost(slot, currentLvl);
    if (save.cash < cost) {
      get().showToast(`Need $${cost.toLocaleString()} for upgrade.`, 'rose');
      return false;
    }
    updateAndPersist(set, (s) => {
      const ov = s.ownedVehicles[vehicleId];
      if (!ov) return s;
      const nextLvl = currentLvl + 1;
      const achievements = [...s.achievements];
      if (nextLvl >= 3 && !achievements.includes('tuner')) achievements.push('tuner');
      return {
        ...s,
        cash: s.cash - cost,
        achievements,
        ownedVehicles: {
          ...s.ownedVehicles,
          [vehicleId]: {
            ...ov,
            upgrades: {
              ...ov.upgrades,
              [slot]: nextLvl,
            },
          },
        },
      };
    });
    get().showToast(`Upgraded ${slot.toUpperCase()} to Tier ${currentLvl + 1}`, 'emerald');
    return true;
  },

  updateCustomization: (vehicleId, partial) => {
    updateAndPersist(set, (s) => {
      const ov = s.ownedVehicles[vehicleId];
      if (!ov) return s;
      return {
        ...s,
        ownedVehicles: {
          ...s.ownedVehicles,
          [vehicleId]: {
            ...ov,
            customization: { ...ov.customization, ...partial },
          },
        },
      };
    });
  },

  updateTuning: (vehicleId, partial) => {
    updateAndPersist(set, (s) => {
      const ov = s.ownedVehicles[vehicleId];
      if (!ov) return s;
      return {
        ...s,
        ownedVehicles: {
          ...s.ownedVehicles,
          [vehicleId]: {
            ...ov,
            tuning: normalizeTuning({ ...(ov.tuning ?? {}), ...partial }),
          },
        },
      };
    });
  },

  addDecal: (vehicleId, decal) => {
    updateAndPersist(set, (s) => {
      const ov = s.ownedVehicles[vehicleId];
      if (!ov || ov.customization.decals.length >= 12) return s;
      return {
        ...s,
        ownedVehicles: {
          ...s.ownedVehicles,
          [vehicleId]: {
            ...ov,
            customization: {
              ...ov.customization,
              decals: [...ov.customization.decals, decal],
            },
          },
        },
      };
    });
  },

  updateDecal: (vehicleId, decalId, partial) => {
    updateAndPersist(set, (s) => {
      const ov = s.ownedVehicles[vehicleId];
      if (!ov) return s;
      return {
        ...s,
        ownedVehicles: {
          ...s.ownedVehicles,
          [vehicleId]: {
            ...ov,
            customization: {
              ...ov.customization,
              decals: ov.customization.decals.map((d) => (d.id === decalId ? { ...d, ...partial } : d)),
            },
          },
        },
      };
    });
  },

  removeDecal: (vehicleId, decalId) => {
    updateAndPersist(set, (s) => {
      const ov = s.ownedVehicles[vehicleId];
      if (!ov) return s;
      return {
        ...s,
        ownedVehicles: {
          ...s.ownedVehicles,
          [vehicleId]: {
            ...ov,
            customization: {
              ...ov.customization,
              decals: ov.customization.decals.filter((d) => d.id !== decalId),
            },
          },
        },
      };
    });
  },

  reorderDecal: (vehicleId, decalId, dir) => {
    updateAndPersist(set, (s) => {
      const ov = s.ownedVehicles[vehicleId];
      if (!ov) return s;
      const list = [...ov.customization.decals];
      const idx = list.findIndex((d) => d.id === decalId);
      const swap = idx + dir;
      if (idx < 0 || swap < 0 || swap >= list.length) return s;
      [list[idx], list[swap]] = [list[swap], list[idx]];
      return {
        ...s,
        ownedVehicles: {
          ...s.ownedVehicles,
          [vehicleId]: {
            ...ov,
            customization: { ...ov.customization, decals: list },
          },
        },
      };
    });
  },

  replaceDecals: (vehicleId, decals) => {
    updateAndPersist(set, (s) => {
      const ov = s.ownedVehicles[vehicleId];
      if (!ov) return s;
      return {
        ...s,
        ownedVehicles: {
          ...s.ownedVehicles,
          [vehicleId]: {
            ...ov,
            customization: { ...ov.customization, decals: decals.slice(0, 12) },
          },
        },
      };
    });
  },

  updateSettings: (partial) => {
    updateAndPersist(set, (s) => ({
      ...s,
      settings: { ...s.settings, ...partial },
    }));
  },

  setTimeOfDay: (tod) => {
    updateAndPersist(set, (s) => ({
      ...s,
      career: { ...s.career, timeOfDay: tod },
      settings: {
        ...s.settings,
        weather: tod === 'day' ? 'day' : s.settings.weather === 'day' ? 'clear-night' : s.settings.weather,
      },
    }));
  },

  setPlayerName: (name) => {
    updateAndPersist(set, (s) => ({
      ...s,
      playerName: name.trim().slice(0, 28) || 'Nightline Driver',
    }));
  },

  recordRaceResult: (event, result) => {
    updateAndPersist(set, (s) => applyRaceResultToSave(s, event, result));
    set({ lastResult: result, screen: 'results' });
  },

  recordPursuitEscape: (bonusCash) => {
    updateAndPersist(set, (s) => {
      const escapes = s.stats.pursuitsEscaped + 1;
      const achievements = [...s.achievements];
      if (!achievements.includes('escape-artist')) achievements.push('escape-artist');
      if (escapes >= 3 && !achievements.includes('heat-survivor')) achievements.push('heat-survivor');
      return {
        ...s,
        cash: s.cash + bonusCash,
        reputation: s.reputation + 140,
        achievements,
        stats: {
          ...s.stats,
          pursuitsEscaped: escapes,
          totalCashEarned: s.stats.totalCashEarned + bonusCash,
        },
      };
    });
    get().showToast(`Pursuit Evaded! +$${bonusCash.toLocaleString()} · +140 Rep`, 'emerald');
  },

  recordFreeRoamBust: (penaltyCash) => {
    updateAndPersist(set, (s) => ({
      ...s,
      cash: Math.max(0, s.cash - penaltyCash),
      stats: { ...s.stats, timesBusted: s.stats.timesBusted + 1 },
    }));
    get().showToast(`Busted! Impound fine -$${penaltyCash.toLocaleString()}`, 'rose');
  },

  recordDistance: (deltaKm, topSpeed) => {
    updateAndPersist(set, (s) => {
      const ov = s.ownedVehicles[s.selectedVehicleId];
      const nextTop = Math.max(s.stats.topSpeedKmh, Math.round(topSpeed));
      const achievements = [...s.achievements];
      if (nextTop >= 260 && !achievements.includes('speed-demon')) achievements.push('speed-demon');
      if (nextTop >= 340 && !achievements.includes('hyper-speed')) achievements.push('hyper-speed');
      return {
        ...s,
        achievements,
        ownedVehicles: ov
          ? {
              ...s.ownedVehicles,
              [ov.vehicleId]: { ...ov, distanceKm: ov.distanceKm + deltaKm },
            }
          : s.ownedVehicles,
        stats: {
          ...s.stats,
          totalDistanceKm: s.stats.totalDistanceKm + deltaKm,
          topSpeedKmh: nextTop,
        },
      };
    });
  },

  recordWorldBonus: (cash, label, rep) => {
    const cleanCash = Math.max(0, Math.round(cash));
    const bonusRep = rep !== undefined ? Math.max(0, Math.round(rep)) : Math.max(5, Math.round(cleanCash / 120));
    if (cleanCash <= 0 && bonusRep <= 0) return;
    updateAndPersist(set, (s) => ({
      ...s,
      cash: s.cash + cleanCash,
      reputation: s.reputation + bonusRep,
      stats: { ...s.stats, totalCashEarned: s.stats.totalCashEarned + cleanCash },
    }));
    const repLabel = bonusRep > 0 && rep !== undefined ? ` · +${bonusRep} REP` : '';
    get().showToast(`${label} · +$${cleanCash.toLocaleString()}${repLabel}`, 'emerald');
  },

  recordWorldProgress: (kind, id) => {
    updateAndPersist(set, (s) => {
      const wp = s.worldProgress ?? createDefaultWorldProgress();
      if (kind === 'trap') {
        if (wp.clearedTrapIds.includes(id)) return s;
        return { ...s, worldProgress: { ...wp, clearedTrapIds: [...wp.clearedTrapIds, id] } };
      }
      if (kind === 'drift') {
        if (wp.clearedDriftZoneIds.includes(id)) return s;
        return { ...s, worldProgress: { ...wp, clearedDriftZoneIds: [...wp.clearedDriftZoneIds, id] } };
      }
      if (kind === 'billboard') {
        if (wp.smashedBillboardIds.includes(id)) return s;
        return { ...s, worldProgress: { ...wp, smashedBillboardIds: [...wp.smashedBillboardIds, id] } };
      }
      if (kind === 'ramp') {
        if (wp.jumpedRampIds.includes(id)) return s;
        return { ...s, worldProgress: { ...wp, jumpedRampIds: [...wp.jumpedRampIds, id] } };
      }
      const distId = id as SaveDataV1['worldProgress'] extends infer W
        ? W extends { discoveredDistrictIds: (infer D)[] }
          ? D
          : never
        : never;
      if (wp.discoveredDistrictIds.includes(distId)) return s;
      return {
        ...s,
        worldProgress: { ...wp, discoveredDistrictIds: [...wp.discoveredDistrictIds, distId] },
      };
    });
  },

  resetSave: () => {
    const fresh = createDefaultSave();
    persistSave(fresh);
    set({ save: fresh, lastResult: null });
    get().showToast('Progress reset to starter profile.', 'amber');
  },

  exportSave: () => exportSaveJson(get().save),

  importSave: (json) => {
    const res = importSaveJson(json);
    if (!res.ok) return { ok: false, error: res.error };
    persistSave(res.save);
    set({ save: res.save });
    get().showToast('Save imported successfully.', 'emerald');
    return { ok: true };
  },
}));
