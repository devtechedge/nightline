export interface DispatchContext {
  heatLevel: number;
  districtName: string;
  speedKmh: number;
  inTunnel?: boolean;
  chopperActive?: boolean;
  vehicleColorName?: string;
  tickSeed: number;
}

const HEAT_LABELS = [
  'Code 1',
  'Code 2',
  'Code 3 Pursuit',
  'Code 3 Tactical',
  'Code 4 Interceptor',
  'Code 5 All-Units',
  'Code 6 Lockdown',
];

/**
 * 100% client-side deterministic police tactical radio scanner line generator.
 * Reacts to exact district, heat tier, speed band, tunnel cover, and chopper lock.
 */
export function generatePoliceDispatchLine(ctx: DispatchContext): string {
  const heatIdx = Math.max(0, Math.min(HEAT_LABELS.length - 1, Math.round(ctx.heatLevel)));
  const code = HEAT_LABELS[heatIdx];
  const spd = Math.round(ctx.speedKmh);
  const color = ctx.vehicleColorName ? `${ctx.vehicleColorName} ` : '';

  if (ctx.inTunnel) {
    return `[${code}] Dispatch: Suspect ducked into tunnel cover in ${ctx.districtName}. Hold exits and seal portals.`;
  }
  if (ctx.chopperActive && ctx.heatLevel >= 4) {
    return `[${code}] Air-1: Spotlight locked on ${color}target in ${ctx.districtName} at ${spd} km/h. Box-in cleared.`;
  }
  const templates = [
    `[${code}] Central: Visual on ${color}suspect northbound in ${ctx.districtName}, clocking ${spd} km/h.`,
    `[${code}] Unit-4: Heavy pursuit through ${ctx.districtName}. Requesting flank intercept at ${spd} km/h.`,
    `[${code}] Tactical: Watch intersection cross-traffic in ${ctx.districtName}. Spike strip units stand by.`,
    `[${code}] Dispatch: All available interceptors converge on ${ctx.districtName} perimeter.`,
  ];
  const idx = Math.abs(Math.imul(ctx.tickSeed + 31, 1103515245)) % templates.length;
  return templates[idx];
}

/** Suggests a human-readable paint label for radio callouts from a hex color. */
export function hexToRadioColor(hex: string): string {
  const c = hex.toLowerCase();
  if (c.startsWith('#f8') || c.startsWith('#ff') || c.startsWith('#e2')) return 'white';
  if (c.startsWith('#0') || c.startsWith('#1')) return 'dark';
  if (c.startsWith('#dc') || c.startsWith('#ef') || c.startsWith('#e1')) return 'red';
  if (c.startsWith('#25') || c.startsWith('#0e') || c.startsWith('#38')) return 'blue';
  if (c.startsWith('#f5') || c.startsWith('#fa') || c.startsWith('#ea')) return 'amber';
  if (c.startsWith('#10') || c.startsWith('#22') || c.startsWith('#34')) return 'green';
  return 'modified';
}
