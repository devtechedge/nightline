import { CoverZoneDef, DistrictDef, DistrictId, Vector2 } from '@/lib/game/types';

export const WORLD_HALF_SIZE = 720; // 1440m x 1440m coherent interconnected city
export const ROAD_WIDTH = 22; // wide boulevard for high-speed passing & drifting
export const ROAD_GRID_LINES = [-480, -240, 0, 240, 480];

export const DISTRICTS: DistrictDef[] = [
  {
    id: 'downtown',
    name: 'Vesper Downtown',
    subtitle: 'Glass Spires & Expressways',
    center: { x: 0, z: -240 },
    radius: 260,
    accentColor: '#22d3ee',
    buildingHeightRange: [48, 128],
    density: 1.0,
    style: 'skyscrapers',
    description: 'High-rise financial core linked by wide neon avenues and fast intersections.',
  },
  {
    id: 'neon-quarter',
    name: 'Neon Quarter',
    subtitle: 'Underground Nightlife',
    center: { x: 0, z: 120 },
    radius: 220,
    accentColor: '#e879f9',
    buildingHeightRange: [22, 64],
    density: 0.95,
    style: 'neon',
    description: 'LED billboards, tight alley loops, and late-night street meets.',
  },
  {
    id: 'harbor',
    name: 'Iron Harbor',
    subtitle: 'Freight Docks & Warehouses',
    center: { x: -420, z: 120 },
    radius: 270,
    accentColor: '#f59e0b',
    buildingHeightRange: [12, 30],
    density: 0.72,
    style: 'industrial',
    description: 'Shipping container yards, broad dockside sweepers, and heavy steel warehouses.',
  },
  {
    id: 'meridian-coast',
    name: 'Meridian Coast',
    subtitle: 'Bayfront Highway',
    center: { x: 420, z: -40 },
    radius: 280,
    accentColor: '#38bdf8',
    buildingHeightRange: [18, 52],
    density: 0.55,
    style: 'coastal',
    description: 'Fast sweeping waterfront boulevards alongside the glowing Vesper bay.',
  },
  {
    id: 'crown-heights',
    name: 'Crown Heights',
    subtitle: 'Ridge Overlooks & Switchbacks',
    center: { x: -340, z: -440 },
    radius: 260,
    accentColor: '#fb7185',
    buildingHeightRange: [14, 34],
    density: 0.5,
    style: 'mountain',
    description: 'Elevated skyline overlooks and technical cornering circuits.',
  },
  {
    id: 'airport',
    name: 'Vesper International',
    subtitle: 'Runway Straight & Terminals',
    center: { x: 300, z: 440 },
    radius: 270,
    accentColor: '#34d399',
    buildingHeightRange: [10, 26],
    density: 0.45,
    style: 'airport',
    description: 'Long flat service roads and wide runway straights built for top-speed runs and drag battles.',
  },
];

export const DISTRICT_MAP: Record<DistrictId, DistrictDef> = DISTRICTS.reduce(
  (acc, d) => {
    acc[d.id] = d;
    return acc;
  },
  {} as Record<DistrictId, DistrictDef>,
);

export function getDistrictAt(x: number, z: number): DistrictDef {
  let nearest = DISTRICTS[0];
  let bestDistSq = Infinity;
  for (const d of DISTRICTS) {
    const dx = x - d.center.x;
    const dz = z - d.center.z;
    const distSq = dx * dx + dz * dz;
    if (distSq < bestDistSq) {
      bestDistSq = distSq;
      nearest = d;
    }
  }
  return nearest;
}

export function isOnRoad(x: number, z: number, margin = 0): boolean {
  const half = ROAD_WIDTH / 2 + margin;
  for (const line of ROAD_GRID_LINES) {
    if (Math.abs(x - line) <= half || Math.abs(z - line) <= half) {
      return true;
    }
  }
  return false;
}

export function getRoadFrictionMultiplier(
  x: number,
  z: number,
  weather: 'clear-night' | 'light-rain' | 'heavy-rain' | 'sunset' | 'day',
): number {
  const onAsphalt = isOnRoad(x, z, 2.5);
  let surface = onAsphalt ? 1.0 : 0.78;
  if (weather === 'light-rain') surface *= 0.86;
  else if (weather === 'heavy-rain') surface *= 0.74;
  else if (weather === 'clear-night') surface *= 0.96; // slightly cool damp night asphalt
  return surface;
}

export const COVER_ZONES: CoverZoneDef[] = [
  { id: 'cover-dt-underpass', name: 'Downtown Skybridge Plaza', district: 'downtown', minX: -54, maxX: 54, minZ: -292, maxZ: -190, ceilingHeight: 11 },
  { id: 'cover-neon-garage', name: 'Neon Quarter Overpass', district: 'neon-quarter', minX: -48, maxX: 48, minZ: 68, maxZ: 158, ceilingHeight: 9.5 },
  { id: 'cover-harbor-shed', name: 'Iron Harbor Cargo Shed', district: 'harbor', minX: -540, maxX: -390, minZ: 60, maxZ: 170, ceilingHeight: 10 },
  { id: 'cover-coast-tunnel', name: 'Meridian Cliffside Arcade', district: 'meridian-coast', minX: 432, maxX: 528, minZ: -195, maxZ: -75, ceilingHeight: 10 },
  { id: 'cover-airport-canopy', name: 'Terminal Arrival Canopy', district: 'airport', minX: 195, maxX: 300, minZ: 205, maxZ: 278, ceilingHeight: 9 },
];

export function isInCoverZone(x: number, z: number): CoverZoneDef | null {
  for (const zone of COVER_ZONES) {
    if (x >= zone.minX && x <= zone.maxX && z >= zone.minZ && z <= zone.maxZ) {
      return zone;
    }
  }
  return null;
}

function smoothstep(edge0: number, edge1: number, x: number): number {
  const t = Math.max(0, Math.min(1, (x - edge0) / (edge1 - edge0)));
  return t * t * (3 - 2 * t);
}

/**
 * Smooth continuous terrain & road elevation field:
 * - Main intersections & airport runway/drag strip remain flat (0m).
 * - Crown Heights northwest ridge rises smoothly up to ~4.8m.
 * - Meridian Bay east coastal expressway arches gently over the marina (~2.6m crest).
 * - Iron Harbor south approach rises slightly along the seawall (~1.4m).
 */
export function getGroundHeight(x: number, z: number): number {
  // Keep airport drag strip & runway completely flat for fair launches and top-speed runs
  if (x > 90 && z > 290) return 0;

  // Keep every major intersection node flat so cross-streets meet cleanly
  for (const lx of ROAD_GRID_LINES) {
    for (const lz of ROAD_GRID_LINES) {
      if (Math.abs(x - lx) < 28 && Math.abs(z - lz) < 28) {
        return 0;
      }
    }
  }

  let h = 0;

  // 1) Crown Heights rolling ridge (NW quadrant)
  if (x < -190 && z < -190) {
    const dist = Math.hypot(x + 480, z + 480);
    const radial = 1 - smoothstep(40, 340, dist);
    const undulation = Math.sin(x * 0.011) * Math.cos(z * 0.011) * 0.55;
    h = Math.max(h, radial * 4.8 + Math.max(0, undulation * radial));
  }

  // 2) Meridian Coast arched bayfront bridge crest along x = 480 between z = -205 and z = -35
  if (Math.abs(x - 480) < 42 && z > -210 && z < -30) {
    const along = 1 - Math.abs(z + 120) / 90;
    const across = 1 - smoothstep(14, 42, Math.abs(x - 480));
    const arch = Math.sin(Math.max(0, Math.min(1, along)) * Math.PI * 0.5);
    h = Math.max(h, arch * arch * across * 2.5);
  }

  // 3) Iron Harbor dockside approach ramp along x = -480 around z = 120
  if (Math.abs(x + 480) < 38 && z > 30 && z < 210) {
    const along = Math.sin(((z - 30) / 180) * Math.PI);
    const across = 1 - smoothstep(14, 38, Math.abs(x + 480));
    h = Math.max(h, along * across * 1.25);
  }

  return h;
}

export const getGroundHeightAt = getGroundHeight;

// Compute city block bounds where buildings/containers can sit without blocking roads
export interface CityBlock {
  cx: number;
  cz: number;
  width: number;
  depth: number;
  district: DistrictDef;
}

export function getCityBlocks(): CityBlock[] {
  const blocks: CityBlock[] = [];
  const edges = [-720, ...ROAD_GRID_LINES, 720];
  const pad = ROAD_WIDTH / 2 + 12;

  for (let ix = 0; ix < edges.length - 1; ix++) {
    for (let iz = 0; iz < edges.length - 1; iz++) {
      const minX = edges[ix] + pad;
      const maxX = edges[ix + 1] - pad;
      const minZ = edges[iz] + pad;
      const maxZ = edges[iz + 1] - pad;
      const width = maxX - minX;
      const depth = maxZ - minZ;
      if (width < 32 || depth < 32) continue;
      const cx = (minX + maxX) * 0.5;
      const cz = (minZ + maxZ) * 0.5;
      // Leave central spawn boulevard vista clear of blocking towers on the east/west side
      const district = getDistrictAt(cx, cz);
      blocks.push({ cx, cz, width, depth, district });
    }
  }
  return blocks;
}

export interface RoadSegment {
  a: Vector2;
  b: Vector2;
}

export function getRoadSegments(): RoadSegment[] {
  const segs: RoadSegment[] = [];
  const min = -WORLD_HALF_SIZE;
  const max = WORLD_HALF_SIZE;
  for (const line of ROAD_GRID_LINES) {
    segs.push({ a: { x: line, z: min }, b: { x: line, z: max } });
    segs.push({ a: { x: min, z: line }, b: { x: max, z: line } });
  }
  return segs;
}

export interface SurfaceInfo {
  type: import('@/lib/game/types').SurfaceType;
  friction: number;
  drag: number;
  tempRate: number;
  roughness: number;
}

/** Deterministic low-frequency puddle mask along road asphalt (0..1). */
export function getRoadPuddleFactor(x: number, z: number): number {
  const n1 = Math.sin(x * 0.043 + z * 0.031) * 0.5 + 0.5;
  const n2 = Math.cos(x * 0.027 - z * 0.052 + 1.3) * 0.5 + 0.5;
  const n3 = Math.sin((x + z) * 0.017) * 0.5 + 0.5;
  const raw = n1 * 0.45 + n2 * 0.35 + n3 * 0.2;
  return raw > 0.64 ? Math.min(1, (raw - 0.64) / 0.28) : 0;
}

/** Returns exact physical & visual surface properties at world coordinates. */
export function getSurfaceAt(
  x: number,
  z: number,
  weather: 'clear-night' | 'light-rain' | 'heavy-rain' | 'sunset' | 'day',
): SurfaceInfo {
  const half = ROAD_WIDTH / 2;
  let distToRoadEdge = Infinity;
  for (const line of ROAD_GRID_LINES) {
    distToRoadEdge = Math.min(distToRoadEdge, Math.abs(Math.abs(x - line) - half), Math.abs(Math.abs(z - line) - half));
  }
  const onAsphalt = isOnRoad(x, z, 0);
  const onRumble = !onAsphalt && isOnRoad(x, z, 1.4) && distToRoadEdge < 1.45;
  const district = getDistrictAt(x, z);
  const isWetWeather = weather === 'light-rain' || weather === 'heavy-rain';
  const weatherGrip =
    weather === 'heavy-rain' ? 0.76 : weather === 'light-rain' ? 0.87 : weather === 'clear-night' ? 0.96 : 1.0;

  if (onRumble) {
    return {
      type: 'rumble-strip',
      friction: 0.88 * weatherGrip,
      drag: 1.15,
      tempRate: 1.15,
      roughness: 0.82,
    };
  }

  if (!onAsphalt) {
    return {
      type: 'gravel',
      friction: 0.72 * (isWetWeather ? 0.88 : 1.0),
      drag: 1.48,
      tempRate: 0.65,
      roughness: 0.96,
    };
  }

  // Harbor steel dock decking
  if (district.id === 'harbor' && (x < -465 || (z > 220 && x < -340))) {
    return {
      type: 'steel-grating',
      friction: (isWetWeather ? 0.68 : 0.86),
      drag: 1.04,
      tempRate: 0.8,
      roughness: 0.35,
    };
  }

  // Airport runway concrete slabs
  if (district.id === 'airport' && z >= 340 && x >= 120) {
    return {
      type: 'airport-concrete',
      friction: 1.05 * (isWetWeather ? 0.86 : 1.0),
      drag: 0.94,
      tempRate: 1.08,
      roughness: 0.68,
    };
  }

  // Rain puddles on city tarmac
  if (isWetWeather) {
    const puddle = getRoadPuddleFactor(x, z);
    if (puddle > (weather === 'heavy-rain' ? 0.15 : 0.45)) {
      return {
        type: 'puddle',
        friction: 0.56 * (1 - puddle * 0.16),
        drag: 1.32 + puddle * 0.25,
        tempRate: 0.35,
        roughness: 0.06,
      };
    }
    return {
      type: 'wet-tarmac',
      friction: weatherGrip,
      drag: 1.05,
      tempRate: 0.62,
      roughness: 0.24,
    };
  }

  return {
    type: 'dry-asphalt',
    friction: 1.0 * weatherGrip,
    drag: 1.0,
    tempRate: 1.0,
    roughness: 0.62,
  };
}

export interface SpeedTrapDef {
  id: string;
  name: string;
  district: DistrictId;
  x: number;
  z: number;
  heading: number;
  targetKmh: number;
  rewardCash: number;
}

export interface DriftZoneDef {
  id: string;
  name: string;
  district: DistrictId;
  x: number;
  z: number;
  radius: number;
  targetScore: number;
  rewardCash: number;
}

export interface StuntRampDef {
  id: string;
  name: string;
  district: DistrictId;
  x: number;
  z: number;
  heading: number;
  width: number;
  length: number;
  height: number;
  rewardCash: number;
}

export interface RepairStationDef {
  id: string;
  name: string;
  district: DistrictId;
  x: number;
  z: number;
  heading: number;
}

export interface PursuitBreakerDef {
  id: string;
  name: string;
  kind: 'gantry' | 'scaffolding' | 'water-tower' | 'donut-sign' | 'fuel-canopy' | 'billboard';
  district: DistrictId;
  x: number;
  z: number;
  blastRadius: number;
}

export interface DestructibleBillboardDef {
  id: string;
  district: DistrictId;
  x: number;
  z: number;
  heading: number;
  rewardCash: number;
}

export const SPEED_TRAPS: SpeedTrapDef[] = [
  { id: 'trap-dt-north', name: 'Downtown Expressway', district: 'downtown', x: 0, z: -360, heading: 0, targetKmh: 255, rewardCash: 1600 },
  { id: 'trap-coast-bay', name: 'Meridian Bayfront', district: 'meridian-coast', x: 480, z: -110, heading: 0, targetKmh: 270, rewardCash: 1900 },
  { id: 'trap-airport-runway', name: 'Runway Straight', district: 'airport', x: 240, z: 480, heading: Math.PI / 2, targetKmh: 310, rewardCash: 2600 },
  { id: 'trap-neon-strip', name: 'Neon Boulevard', district: 'neon-quarter', x: 120, z: 240, heading: Math.PI / 2, targetKmh: 235, rewardCash: 1500 },
  { id: 'trap-harbor-pier', name: 'Iron Pier Straight', district: 'harbor', x: -480, z: 100, heading: 0, targetKmh: 240, rewardCash: 1500 },
  { id: 'trap-crown-ridge', name: 'Crown Ridge Dash', district: 'crown-heights', x: -240, z: -480, heading: Math.PI / 2, targetKmh: 245, rewardCash: 1700 },
];

export const DRIFT_ZONES: DriftZoneDef[] = [
  { id: 'dz-neon-plaza', name: 'Neon Quarter Loop', district: 'neon-quarter', x: 0, z: 240, radius: 52, targetScore: 1800, rewardCash: 1800 },
  { id: 'dz-harbor-dock', name: 'Dockside Hairpin', district: 'harbor', x: -480, z: 240, radius: 54, targetScore: 2200, rewardCash: 2000 },
  { id: 'dz-crown-crest', name: 'Crown Switchback', district: 'crown-heights', x: -480, z: -480, radius: 54, targetScore: 2400, rewardCash: 2200 },
  { id: 'dz-coast-turn', name: 'Bayfront Sweeper', district: 'meridian-coast', x: 480, z: 0, radius: 52, targetScore: 2100, rewardCash: 1900 },
];

export const STUNT_RAMPS: StuntRampDef[] = [
  { id: 'ramp-airport-1', name: 'Tarmac Kicker', district: 'airport', x: 350, z: 480, heading: Math.PI / 2, width: 9, length: 13, height: 2.8, rewardCash: 1500 },
  { id: 'ramp-coast-1', name: 'Seawall Launch', district: 'meridian-coast', x: 480, z: 120, heading: 0, width: 8.5, length: 12, height: 2.4, rewardCash: 1400 },
  { id: 'ramp-harbor-1', name: 'Cargo Skip', district: 'harbor', x: -360, z: 240, heading: -Math.PI / 2, width: 8.5, length: 12, height: 2.5, rewardCash: 1450 },
  { id: 'ramp-dt-1', name: 'Skyline Bridge', district: 'downtown', x: 0, z: -130, heading: 0, width: 8, length: 11.5, height: 2.2, rewardCash: 1300 },
];

export const REPAIR_STATIONS: RepairStationDef[] = [
  { id: 'rep-dt', name: 'Vesper Pit Stop', district: 'downtown', x: 0, z: -200, heading: 0 },
  { id: 'rep-neon', name: 'Neon Auto Works', district: 'neon-quarter', x: -120, z: 0, heading: Math.PI / 2 },
  { id: 'rep-harbor', name: 'Dockside Service', district: 'harbor', x: -240, z: 120, heading: 0 },
  { id: 'rep-coast', name: 'Meridian Bay Fuel', district: 'meridian-coast', x: 240, z: -120, heading: 0 },
  { id: 'rep-airport', name: 'Aero Fuel Bay', district: 'airport', x: 480, z: 360, heading: 0 },
];

export const PURSUIT_BREAKERS: PursuitBreakerDef[] = [
  { id: 'pb-dt-gantry', name: 'Skybridge Gantry', kind: 'gantry', district: 'downtown', x: 0, z: -480, blastRadius: 28 },
  { id: 'pb-neon-sign', name: 'Neon Archway', kind: 'donut-sign', district: 'neon-quarter', x: 0, z: 120, blastRadius: 28 },
  { id: 'pb-harbor-tower', name: 'Harbor Water Tower', kind: 'water-tower', district: 'harbor', x: -480, z: 0, blastRadius: 30 },
  { id: 'pb-coast-scaffold', name: 'Coastal Scaffolding', kind: 'scaffolding', district: 'meridian-coast', x: 480, z: -240, blastRadius: 28 },
  { id: 'pb-crown-billboard', name: 'Ridge Billboard', kind: 'billboard', district: 'crown-heights', x: -240, z: -240, blastRadius: 28 },
  { id: 'pb-airport-canopy', name: 'Terminal Canopy', kind: 'fuel-canopy', district: 'airport', x: 240, z: 240, blastRadius: 30 },
];

export const DESTRUCTIBLE_BILLBOARDS: DestructibleBillboardDef[] = [
  { id: 'bb-1', district: 'downtown', x: -120, z: -240, heading: Math.PI / 2, rewardCash: 1000 },
  { id: 'bb-2', district: 'neon-quarter', x: 120, z: 0, heading: Math.PI / 2, rewardCash: 1000 },
  { id: 'bb-3', district: 'harbor', x: -240, z: 240, heading: 0, rewardCash: 1100 },
  { id: 'bb-4', district: 'meridian-coast', x: 360, z: -240, heading: Math.PI / 2, rewardCash: 1200 },
  { id: 'bb-5', district: 'crown-heights', x: -480, z: -360, heading: 0, rewardCash: 1300 },
  { id: 'bb-6', district: 'airport', x: 0, z: 480, heading: Math.PI / 2, rewardCash: 1400 },
];

export interface TunnelZoneDef {
  id: string;
  name: string;
  minX: number;
  maxX: number;
  minZ: number;
  maxZ: number;
  ceilingY: number;
}

export interface OverpassDeckDef {
  id: string;
  name: string;
  minX: number;
  maxX: number;
  minZ: number;
  maxZ: number;
  deckY: number;
  clearanceY: number;
}

export interface ChopShopDef {
  id: string;
  name: string;
  district: DistrictId;
  x: number;
  z: number;
  costCash: number;
}

export const TUNNEL_ZONES: TunnelZoneDef[] = [
  { id: 'tun-harbor', name: 'Harbor Underpass Tunnel', minX: -498, maxX: -462, minZ: -120, maxZ: 20, ceilingY: 7.4 },
  { id: 'tun-dt-cross', name: 'Midtown Express Tube', minX: -90, maxX: 90, minZ: -256, maxZ: -224, ceilingY: 7.2 },
];

export const OVERPASS_DECKS: OverpassDeckDef[] = [
  { id: 'ov-skyway', name: 'Meridian Skyway Deck', minX: 466, maxX: 494, minZ: -220, maxZ: 20, deckY: 6.2, clearanceY: 5.4 },
  { id: 'ov-parking', name: 'Downtown Spiral Roof', minX: 118, maxX: 162, minZ: -182, maxZ: -138, deckY: 8.0, clearanceY: 7.2 },
];

export const CHOP_SHOPS: ChopShopDef[] = [
  { id: 'chop-harbor', name: 'Rustbelt Plate & Paint', district: 'harbor', x: -240, z: -120, costCash: 1500 },
  { id: 'chop-neon', name: 'Underground Swap Shop', district: 'neon-quarter', x: 240, z: 120, costCash: 2000 },
];

/**
 * Multi-layer elevation query supporting elevated overpass decks and rooftop
 * pads with pass-underneath clearance.
 */
export function getSurfaceLayerAt(
  x: number,
  currentY: number,
  z: number,
): { y: number; layer: 'ground' | 'overpass' | 'tunnel'; zoneName?: string } {
  const base = getGroundHeight(x, z);
  for (const ov of OVERPASS_DECKS) {
    if (x >= ov.minX && x <= ov.maxX && z >= ov.minZ && z <= ov.maxZ) {
      // Only snap to upper deck if vehicle is already near or above deck height
      if (currentY >= ov.deckY - 1.6) {
        return { y: ov.deckY, layer: 'overpass', zoneName: ov.name };
      }
    }
  }
  for (const tun of TUNNEL_ZONES) {
    if (x >= tun.minX && x <= tun.maxX && z >= tun.minZ && z <= tun.maxZ) {
      return { y: base, layer: 'tunnel', zoneName: tun.name };
    }
  }
  return { y: base, layer: 'ground' };
}

/** Smooth 0..1 factor for exposure darkening & canyon reverb inside tunnels/underpasses. */
export function getTunnelFactorAt(x: number, z: number): number {
  for (const tun of TUNNEL_ZONES) {
    if (x >= tun.minX && x <= tun.maxX && z >= tun.minZ && z <= tun.maxZ) {
      return 1;
    }
  }
  for (const ov of OVERPASS_DECKS) {
    if (x >= ov.minX && x <= ov.maxX && z >= ov.minZ && z <= ov.maxZ) {
      return 0.68;
    }
  }
  return 0;
}


