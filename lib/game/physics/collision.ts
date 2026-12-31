import type { ColliderAABB } from '@/lib/game/physics/step';
import type { VehiclePhysicsState } from '@/lib/game/types';

export interface VehicleOBB {
  cx: number;
  cz: number;
  heading: number; // 0 faces -Z
  halfWidth: number;
  halfLength: number;
}

export interface CollisionManifold {
  collided: boolean;
  nx: number; // contact normal pointing toward box A
  nz: number;
  penetration: number;
  contactX: number;
  contactZ: number;
}

function getAxes(obb: VehicleOBB): [number, number, number, number] {
  const fx = -Math.sin(obb.heading);
  const fz = -Math.cos(obb.heading);
  const rx = Math.cos(obb.heading);
  const rz = -Math.sin(obb.heading);
  return [fx, fz, rx, rz];
}

function projectOBB(obb: VehicleOBB, ax: number, az: number): number {
  const [fx, fz, rx, rz] = getAxes(obb);
  return (
    Math.abs(fx * ax + fz * az) * obb.halfLength +
    Math.abs(rx * ax + rz * az) * obb.halfWidth
  );
}

/** Exact 2D Separating Axis Theorem (SAT) test between two oriented bounding boxes. */
export function resolveOBBvsOBB(a: VehicleOBB, b: VehicleOBB): CollisionManifold {
  const [afx, afz, arx, arz] = getAxes(a);
  const [bfx, bfz, brx, brz] = getAxes(b);
  const dx = a.cx - b.cx;
  const dz = a.cz - b.cz;

  const axes: [number, number][] = [
    [afx, afz],
    [arx, arz],
    [bfx, bfz],
    [brx, brz],
  ];

  let minOverlap = Infinity;
  let bestNx = 0;
  let bestNz = 1;

  for (let i = 0; i < axes.length; i++) {
    const [ax, az] = axes[i];
    const dist = Math.abs(dx * ax + dz * az);
    const ra = projectOBB(a, ax, az);
    const rb = projectOBB(b, ax, az);
    const overlap = ra + rb - dist;
    if (overlap <= 0) {
      return { collided: false, nx: 0, nz: 0, penetration: 0, contactX: 0, contactZ: 0 };
    }
    if (overlap < minOverlap) {
      minOverlap = overlap;
      const sign = dx * ax + dz * az >= 0 ? 1 : -1;
      bestNx = ax * sign;
      bestNz = az * sign;
    }
  }

  return {
    collided: true,
    nx: bestNx,
    nz: bestNz,
    penetration: minOverlap,
    contactX: (a.cx + b.cx) * 0.5,
    contactZ: (a.cz + b.cz) * 0.5,
  };
}

/** Exact 2D SAT test between a vehicle OBB and an axis-aligned building/wall AABB. */
export function resolveOBBvsAABB(obb: VehicleOBB, box: ColliderAABB): CollisionManifold {
  const aabbObb: VehicleOBB = {
    cx: (box.minX + box.maxX) * 0.5,
    cz: (box.minZ + box.maxZ) * 0.5,
    heading: 0,
    halfWidth: (box.maxX - box.minX) * 0.5,
    halfLength: (box.maxZ - box.minZ) * 0.5,
  };
  return resolveOBBvsOBB(obb, aabbObb);
}

/**
 * Resolves two-body momentum impulse with restitution, Coulomb friction, and angular
 * spin transfer (suitable for car-to-car, police PIT, and rival shunts).
 */
export function applyRigidBodyImpulse(opts: {
  va: { vx: number; vz: number; mass: number };
  vb: { vx: number; vz: number; mass: number };
  manifold: CollisionManifold;
  restitution?: number;
  friction?: number;
}): { impulseMag: number; dvAx: number; dvAz: number; dvBx: number; dvBz: number } {
  const { va, vb, manifold } = opts;
  const e = opts.restitution ?? 0.34;
  const mu = opts.friction ?? 0.25;
  const rvx = va.vx - vb.vx;
  const rvz = va.vz - vb.vz;
  const vn = rvx * manifold.nx + rvz * manifold.nz;
  if (vn >= 0) {
    return { impulseMag: 0, dvAx: 0, dvAz: 0, dvBx: 0, dvBz: 0 };
  }
  const invMa = 1 / Math.max(200, va.mass);
  const invMb = 1 / Math.max(200, vb.mass);
  const j = (-(1 + e) * vn) / (invMa + invMb);

  const tx = -manifold.nz;
  const tz = manifold.nx;
  const vt = rvx * tx + rvz * tz;
  const jtRaw = -vt / (invMa + invMb);
  const jt = Math.max(-j * mu, Math.min(j * mu, jtRaw));

  const ix = manifold.nx * j + tx * jt;
  const iz = manifold.nz * j + tz * jt;

  return {
    impulseMag: j,
    dvAx: ix * invMa,
    dvAz: iz * invMa,
    dvBx: -ix * invMb,
    dvBz: -iz * invMb,
  };
}

/** Applies localized front/rear/left/right corner damage & emergent mechanical faults. */
export function applyCornerDamage(
  state: VehiclePhysicsState,
  nx: number,
  nz: number,
  hitSpeed: number,
): void {
  if (hitSpeed <= 6) return;
  const intensity = Math.min(0.45, (hitSpeed - 6) * 0.012);
  if (!state.cornerDamage) {
    state.cornerDamage = { front: 0, rear: 0, left: 0, right: 0 };
  }

  const fwdX = -Math.sin(state.heading);
  const fwdZ = -Math.cos(state.heading);
  const rightX = Math.cos(state.heading);
  const rightZ = -Math.sin(state.heading);

  const dotFwd = nx * fwdX + nz * fwdZ; // negative = front hit
  const dotRight = nx * rightX + nz * rightZ; // negative = right side hit

  if (dotFwd < -0.35) {
    state.cornerDamage.front = Math.min(1, state.cornerDamage.front + intensity);
    if (hitSpeed > 18) {
      state.radiatorLeak = Math.min(1, (state.radiatorLeak ?? 0) + intensity * 0.55);
    }
    if (Math.abs(dotRight) > 0.2 && hitSpeed > 14) {
      const pullDir = dotRight > 0 ? -1 : 1;
      state.alignmentPull = Math.max(-0.22, Math.min(0.22, (state.alignmentPull ?? 0) + pullDir * intensity * 0.22));
    }
  } else if (dotFwd > 0.35) {
    state.cornerDamage.rear = Math.min(1, state.cornerDamage.rear + intensity);
    if (hitSpeed > 18) {
      state.gearboxGrind = Math.min(1, (state.gearboxGrind ?? 0) + intensity * 0.45);
    }
  }

  if (dotRight < -0.35) {
    state.cornerDamage.right = Math.min(1, state.cornerDamage.right + intensity);
  } else if (dotRight > 0.35) {
    state.cornerDamage.left = Math.min(1, state.cornerDamage.left + intensity);
  }
}
