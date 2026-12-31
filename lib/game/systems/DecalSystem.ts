import * as THREE from 'three';
import { getGroundHeight } from '@/lib/data/districts';
import type { SurfaceType } from '@/lib/game/types';

/** Computes normalized terrain surface normal at (x, z) via finite differences. */
export function computeSurfaceNormalAt(x: number, z: number, eps = 0.65): { nx: number; ny: number; nz: number } {
  const hL = getGroundHeight(x - eps, z);
  const hR = getGroundHeight(x + eps, z);
  const hD = getGroundHeight(x, z - eps);
  const hU = getGroundHeight(x, z + eps);
  const nx = hL - hR;
  const ny = eps * 2;
  const nz = hD - hU;
  const inv = 1 / Math.max(1e-5, Math.hypot(nx, ny, nz));
  return { nx: nx * inv, ny: ny * inv, nz: nz * inv };
}

/**
 * Persistent ring-buffered terrain-aligned skidmark, drift rubber ribbon,
 * gravel rut, wet puddle displacement, and punctured-rim scorch trail system.
 */
export class DecalSystem {
  private readonly mesh: THREE.InstancedMesh;
  private readonly maxMarks: number;
  private cursor = 0;
  private lastEmitX = 99999;
  private lastEmitZ = 99999;
  private readonly dummy = new THREE.Object3D();
  private readonly color = new THREE.Color();
  private readonly upVec = new THREE.Vector3(0, 1, 0);
  private readonly normVec = new THREE.Vector3();
  private readonly alignQuat = new THREE.Quaternion();
  private readonly yawQuat = new THREE.Quaternion();

  constructor(scene: THREE.Scene, maxMarks = 640) {
    this.maxMarks = maxMarks;
    const geo = new THREE.PlaneGeometry(0.4, 1.45);
    geo.rotateX(-Math.PI / 2);
    const mat = new THREE.MeshBasicMaterial({
      color: 0xffffff,
      transparent: true,
      opacity: 0.48,
      depthWrite: false,
      polygonOffset: true,
      polygonOffsetFactor: -3,
    });
    this.mesh = new THREE.InstancedMesh(geo, mat, maxMarks);
    this.mesh.frustumCulled = false;

    this.dummy.position.set(0, -999, 0);
    this.dummy.scale.set(0.01, 0.01, 0.01);
    this.dummy.updateMatrix();
    for (let i = 0; i < maxMarks; i++) {
      this.mesh.setMatrixAt(i, this.dummy.matrix);
    }
    this.mesh.instanceMatrix.needsUpdate = true;
    scene.add(this.mesh);
  }

  public emitPair(
    x: number,
    z: number,
    heading: number,
    halfTrack: number,
    wheelBaseBack: number,
    isWet: boolean,
    isBike: boolean,
    opts?: {
      surface?: SurfaceType;
      tireTemp?: number;
      punctured?: boolean;
      slipRatioScale?: number;
    },
  ): void {
    const moved = Math.hypot(x - this.lastEmitX, z - this.lastEmitZ);
    if (moved < 0.72) return;
    this.lastEmitX = x;
    this.lastEmitZ = z;

    const bx = Math.sin(heading) * wheelBaseBack;
    const bz = Math.cos(heading) * wheelBaseBack;
    const rx = Math.cos(heading);
    const rz = -Math.sin(heading);

    const surf = opts?.surface ?? (isWet ? 'wet-tarmac' : 'dry-asphalt');
    const temp = Math.max(0, Math.min(1, opts?.tireTemp ?? 0.55));
    const col = opts?.punctured
      ? 0x7c2d12
      : surf === 'gravel'
        ? 0x786246
        : isWet
          ? 0x0f172a
          : temp > 0.8
            ? 0x09090b
            : 0x111827;
    const widthScale = Math.max(0.75, Math.min(1.65, (opts?.slipRatioScale ?? 1.0) * (0.9 + temp * 0.35)));
    const lenScale = Math.max(0.85, Math.min(1.45, moved / 0.95));

    if (isBike) {
      this.stamp(x + bx, z + bz, heading, col, widthScale * 0.72, lenScale);
    } else {
      this.stamp(x + bx + rx * halfTrack, z + bz + rz * halfTrack, heading, col, widthScale, lenScale);
      this.stamp(x + bx - rx * halfTrack, z + bz - rz * halfTrack, heading, col, widthScale, lenScale);
    }
    this.mesh.instanceMatrix.needsUpdate = true;
    if (this.mesh.instanceColor) this.mesh.instanceColor.needsUpdate = true;
  }

  private stamp(x: number, z: number, heading: number, colorHex: number, wScale = 1, lScale = 1): void {
    const gy = getGroundHeight(x, z);
    const n = computeSurfaceNormalAt(x, z);
    this.normVec.set(n.nx, n.ny, n.nz);
    this.alignQuat.setFromUnitVectors(this.upVec, this.normVec);
    this.yawQuat.setFromAxisAngle(this.upVec, heading);

    this.dummy.position.set(x, gy + 0.036, z);
    this.dummy.quaternion.copy(this.alignQuat).multiply(this.yawQuat);
    this.dummy.scale.set(wScale, 1, lScale);
    this.dummy.updateMatrix();
    this.mesh.setMatrixAt(this.cursor, this.dummy.matrix);
    this.color.setHex(colorHex);
    this.mesh.setColorAt(this.cursor, this.color);
    this.cursor = (this.cursor + 1) % this.maxMarks;
  }

  public dispose(): void {
    this.mesh.geometry.dispose();
    (this.mesh.material as THREE.Material).dispose();
  }
}
