import { PhotoLut, ReplayCameraPreset, SurfaceType } from '@/lib/game/types';

export const SURFACE_LABELS: Record<SurfaceType, { label: string; color: string }> = {
  'dry-asphalt': { label: 'DRY', color: 'text-slate-300' },
  'wet-tarmac': { label: 'WET', color: 'text-sky-300' },
  puddle: { label: 'PUDDLE', color: 'text-cyan-300' },
  gravel: { label: 'GRAVEL', color: 'text-amber-300' },
  'steel-grating': { label: 'STEEL', color: 'text-slate-200' },
  'airport-concrete': { label: 'CONCRETE', color: 'text-emerald-300' },
  'rumble-strip': { label: 'RUMBLE', color: 'text-rose-300' },
};

export const PHOTO_LUTS: { id: PhotoLut; label: string }[] = [
  { id: 'none', label: 'RAW' },
  { id: 'cinema', label: 'CINEMA' },
  { id: 'cyber', label: 'CYBER' },
  { id: 'golden', label: 'GOLDEN' },
  { id: 'mono', label: 'MONO' },
];

export const REPLAY_SPEEDS: Array<0.25 | 0.5 | 1 | 2> = [0.25, 0.5, 1, 2];

export const REPLAY_CAMS: Array<{ id: ReplayCameraPreset; label: string }> = [
  { id: 'chase', label: 'Chase' },
  { id: 'close-chase', label: 'Close' },
  { id: 'hood', label: 'Hood' },
  { id: 'bumper', label: 'Bumper' },
  { id: 'cockpit', label: 'Cockpit' },
  { id: 'trackside', label: 'TV' },
  { id: 'helicopter', label: 'Heli' },
  { id: 'orbit', label: 'Orbit' },
];

export function formatHudTime(sec: number): string {
  const m = Math.floor(sec / 60);
  const s = Math.floor(sec % 60);
  const ms = Math.floor((sec % 1) * 100);
  return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}.${String(ms).padStart(2, '0')}`;
}
