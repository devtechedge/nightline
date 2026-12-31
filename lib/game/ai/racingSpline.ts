import type { Vector2 } from '@/lib/game/types';

/** Evaluates a uniform Catmull-Rom spline point at local parameter t in [0, 1]. */
export function sampleCatmullRom(p0: Vector2, p1: Vector2, p2: Vector2, p3: Vector2, t: number): Vector2 {
  const t2 = t * t;
  const t3 = t2 * t;
  const x =
    0.5 *
    (2 * p1.x +
      (-p0.x + p2.x) * t +
      (2 * p0.x - 5 * p1.x + 4 * p2.x - p3.x) * t2 +
      (-p0.x + 3 * p1.x - 3 * p2.x + p3.x) * t3);
  const z =
    0.5 *
    (2 * p1.z +
      (-p0.z + p2.z) * t +
      (2 * p0.z - 5 * p1.z + 4 * p2.z - p3.z) * t2 +
      (-p0.z + 3 * p1.z - 3 * p2.z + p3.z) * t3);
  return { x, z };
}

/**
 * Estimates turning curvature (radians / meter) between three consecutive points
 * along a racing polyline or spline.
 */
export function computeTurnCurvature(prev: Vector2, curr: Vector2, next: Vector2): number {
  const ax = curr.x - prev.x;
  const az = curr.z - prev.z;
  const bx = next.x - curr.x;
  const bz = next.z - curr.z;
  const la = Math.hypot(ax, az);
  const lb = Math.hypot(bx, bz);
  if (la < 0.5 || lb < 0.5) return 0;
  const dot = Math.max(-1, Math.min(1, (ax * bx + az * bz) / (la * lb)));
  const turnAngle = Math.acos(dot);
  return turnAngle / Math.max(2, (la + lb) * 0.5);
}

/**
 * Curvature-limited safe cornering speed in km/h given tire lateral grip factor.
 * v_max = sqrt(mu * g / curvature)
 */
export function computeCornerSpeedLimitKmh(
  curvatureRadPerM: number,
  maxSpeedKmh: number,
  gripMult = 1.0,
): number {
  const k = Math.max(0, curvatureRadPerM);
  if (k < 0.004) return maxSpeedKmh;
  const latAccelMax = 13.5 * Math.max(0.55, gripMult);
  const safeMs = Math.sqrt(latAccelMax / k);
  return Math.max(58, Math.min(maxSpeedKmh, safeMs * 3.6));
}

/** Evaluates race sector index (0 = S1, 1 = S2, 2 = S3) from checkpoint progress. */
export function getRaceSectorIndex(checkpointIdx: number, totalCheckpoints: number): 0 | 1 | 2 {
  const ratio = checkpointIdx / Math.max(1, totalCheckpoints);
  if (ratio < 1 / 3) return 0;
  if (ratio < 2 / 3) return 1;
  return 2;
}
