import { ROAD_GRID_LINES, WORLD_HALF_SIZE } from '@/lib/data/districts';

export type TrafficTurnIntent = 'straight' | 'left' | 'right';

/** Deterministic hash selecting whether a traffic car continues straight or turns at an intersection. */
export function decideIntersectionTurn(
  carIndex: number,
  intersectionCoord: number,
  axis: 'x' | 'z',
  dir: 1 | -1,
): TrafficTurnIntent {
  // Keep outer perimeter seawall intersections turning inward safely
  const limit = WORLD_HALF_SIZE - 160;
  if (axis === 'z' && intersectionCoord * dir > limit) {
    return (carIndex + intersectionCoord) % 2 === 0 ? 'left' : 'right';
  }
  const h = Math.abs(Math.imul(carIndex + 17, 2654435761) ^ Math.imul(intersectionCoord + 1013, 1597334677));
  const roll = h % 10;
  if (roll === 0) return 'left';
  if (roll === 1) return 'right';
  return 'straight';
}

/** Computes new travel axis/direction after a 90° intersection turn. */
export function applyIntersectionTurn(
  axis: 'x' | 'z',
  dir: 1 | -1,
  intent: TrafficTurnIntent,
): { axis: 'x' | 'z'; dir: 1 | -1 } {
  if (intent === 'straight') return { axis, dir };
  // Right-hand turn matrix matching vehicle heading convention (0 faces -Z)
  if (axis === 'z') {
    return { axis: 'x', dir: (intent === 'right' ? -dir : dir) as 1 | -1 };
  }
  return { axis: 'z', dir: (intent === 'right' ? dir : -dir) as 1 | -1 };
}

/** Finds nearest upcoming intersection coordinate along the active road axis. */
export function getUpcomingIntersection(pos: number, dir: 1 | -1): { coord: number; dist: number } | null {
  let best: { coord: number; dist: number } | null = null;
  for (let i = 0; i < ROAD_GRID_LINES.length; i++) {
    const line = ROAD_GRID_LINES[i];
    const dist = (line - pos) * dir;
    if (dist > 0 && dist < 48 && (!best || dist < best.dist)) {
      best = { coord: line, dist };
    }
  }
  return best;
}
