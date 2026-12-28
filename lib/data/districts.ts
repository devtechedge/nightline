import { DistrictDef, DistrictId, Vector2 } from '@/lib/game/types';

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

export function getGroundHeight(x: number, z: number): number {
  // Subtle elevation only outside main flat road grid so intersections stay seamless
  if (isOnRoad(x, z, 10)) return 0;
  // Gentle Crown Heights ridge outside roads
  if (x < -280 && z < -300) {
    const dist = Math.hypot(x + 480, z + 480);
    return Math.max(0, 1.5 - dist * 0.004);
  }
  return 0;
}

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
