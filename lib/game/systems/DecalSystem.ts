import * as THREE from 'three';

/**
 * Persistent ring-buffered tire skidmarks, drift rubber ribbons, and burnout
 * marks aligned cleanly to road surface normals with polygonOffset.
 */
export class DecalSystem {
  private readonly mesh: THREE.InstancedMesh;
  private readonly maxMarks: number;
  private cursor = 0;
  private lastEmitX = 99999;
  private lastEmitZ = 99999;
  private readonly dummy = new THREE.Object3D();
  private readonly color = new THREE.Color();

  constructor(scene: THREE.Scene, maxMarks = 420) {
    this.maxMarks = maxMarks;
    const geo = new THREE.PlaneGeometry(0.42, 1.35);
    geo.rotateX(-Math.PI / 2);
    const mat = new THREE.MeshBasicMaterial({
      color: 0xffffff,
      transparent: true,
      opacity: 0.42,
      depthWrite: false,
      polygonOffset: true,
      polygonOffsetFactor: -2,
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
  ): void {
    const moved = Math.hypot(x - this.lastEmitX, z - this.lastEmitZ);
    if (moved < 0.85) return;
    this.lastEmitX = x;
    this.lastEmitZ = z;

    const bx = Math.sin(heading) * wheelBaseBack;
    const bz = Math.cos(heading) * wheelBaseBack;
    const rx = Math.cos(heading);
    const rz = -Math.sin(heading);

    const col = isWet ? 0x0f172a : 0x111827;
    if (isBike) {
      this.stamp(x + bx, z + bz, heading, col);
    } else {
      this.stamp(x + bx + rx * halfTrack, z + bz + rz * halfTrack, heading, col);
      this.stamp(x + bx - rx * halfTrack, z + bz - rz * halfTrack, heading, col);
    }
    this.mesh.instanceMatrix.needsUpdate = true;
    if (this.mesh.instanceColor) this.mesh.instanceColor.needsUpdate = true;
  }

  private stamp(x: number, z: number, heading: number, colorHex: number): void {
    this.dummy.position.set(x, 0.032, z);
    this.dummy.rotation.set(0, heading, 0);
    this.dummy.scale.set(1, 1, 1);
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
