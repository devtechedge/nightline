import type { DistrictId, TuningSettings, UpgradeLevels } from '@/lib/game/types';

export interface TurfCrewDef {
  districtId: DistrictId;
  crewName: string;
  bossName: string;
  accentColor: string;
  controlTargetPts: number;
}

export const TURF_CREWS: TurfCrewDef[] = [
  { districtId: 'downtown', crewName: 'Apex Syndicate', bossName: 'Kestrel', accentColor: '#22d3ee', controlTargetPts: 100 },
  { districtId: 'neon-quarter', crewName: 'Midnight Drift Club', bossName: 'Sideways', accentColor: '#e879f9', controlTargetPts: 100 },
  { districtId: 'harbor', crewName: 'Iron Dock Runners', bossName: 'V8 Iron', accentColor: '#f59e0b', controlTargetPts: 100 },
  { districtId: 'meridian-coast', crewName: 'Bluewater GT', bossName: 'Northwind', accentColor: '#38bdf8', controlTargetPts: 100 },
  { districtId: 'crown-heights', crewName: 'Ridge Phantoms', bossName: 'Mirage', accentColor: '#fb7185', controlTargetPts: 100 },
];

export type TurfControlMap = Partial<Record<DistrictId, number>>; // 0..100 control per district

/** Increments player turf control for a district and reports takeover completion. */
export function advanceTurfControl(
  turf: TurfControlMap,
  districtId: DistrictId,
  points: number,
): { next: TurfControlMap; takenOver: boolean } {
  const prev = Math.max(0, Math.min(100, turf[districtId] ?? 0));
  const updated = Math.max(0, Math.min(100, prev + Math.max(0, points)));
  return {
    next: { ...turf, [districtId]: updated },
    takenOver: prev < 100 && updated >= 100,
  };
}

export interface GarageBuildSharePayload {
  v: 1;
  vehicleId: string;
  upgrades: UpgradeLevels;
  tuning?: TuningSettings;
}

/** Encodes a garage build & dyno tune into a portable JSON share code string. */
export function encodeBuildShareCode(payload: Omit<GarageBuildSharePayload, 'v'>): string {
  const full: GarageBuildSharePayload = { v: 1, ...payload };
  return JSON.stringify(full);
}

/** Safely parses and validates an imported garage build share code. */
export function decodeBuildShareCode(code: string): GarageBuildSharePayload {
  const parsed = JSON.parse(code) as Partial<GarageBuildSharePayload>;
  if (!parsed || parsed.v !== 1 || typeof parsed.vehicleId !== 'string' || !parsed.upgrades) {
    throw new Error('Invalid garage build share code.');
  }
  return {
    v: 1,
    vehicleId: parsed.vehicleId,
    upgrades: parsed.upgrades,
    tuning: parsed.tuning,
  };
}
