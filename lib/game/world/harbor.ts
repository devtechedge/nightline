import * as THREE from 'three';
import type { ColliderAABB } from '@/lib/game/physics';

/**
 * Builds Iron Harbor shipping container stacks and registers base-row colliders.
 */
export function buildHarborContainers(
  group: THREE.Group,
  colliders: ColliderAABB[],
  disposables: { dispose: () => void }[],
): void {
  const dummy = new THREE.Object3D();
  const tmpColor = new THREE.Color();
  const containerGeo = new THREE.BoxGeometry(12, 4.2, 4.4);
  const containerMat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.68, metalness: 0.32 });
  disposables.push(containerGeo, containerMat);

  const containerColors = ['#b45309', '#0369a1', '#be123c', '#047857', '#334155'];
  const cCount = 36;
  const containers = new THREE.InstancedMesh(containerGeo, containerMat, cCount);
  for (let i = 0; i < cCount; i++) {
    const cx = -600 + (i % 6) * 18;
    const cz = 180 + Math.floor(i / 6) * 12;
    const stacked = (i % 3 === 0 ? 4.2 : 0) + 2.1;
    dummy.position.set(cx, stacked, cz);
    dummy.rotation.set(0, 0, 0);
    dummy.scale.set(1, 1, 1);
    dummy.updateMatrix();
    containers.setMatrixAt(i, dummy.matrix);
    tmpColor.set(containerColors[i % containerColors.length]);
    containers.setColorAt(i, tmpColor);
    if (stacked < 4) {
      colliders.push({
        minX: cx - 6,
        maxX: cx + 6,
        minZ: cz - 2.2,
        maxZ: cz + 2.2,
        height: 4.2,
      });
    }
  }
  containers.instanceMatrix.needsUpdate = true;
  if (containers.instanceColor) containers.instanceColor.needsUpdate = true;
  group.add(containers);
}
