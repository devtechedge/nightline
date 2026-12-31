import * as THREE from 'three';
import { getGroundHeight } from '@/lib/data/districts';
import type { ColliderAABB } from '@/lib/game/physics';

export interface HarborHandle {
  updateCranes: (elapsed: number) => void;
}

/**
 * Builds Iron Harbor shipping container stacks with base-row colliders and
 * animated overhead gantry cranes that gently traverse and sway cables.
 */
export function buildHarborContainers(
  group: THREE.Group,
  colliders: ColliderAABB[],
  disposables: { dispose: () => void }[],
): HarborHandle {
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
    dummy.position.set(cx, getGroundHeight(cx, cz) + stacked, cz);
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

  // Towering harbor gantry cranes with swaying spreader trolleys
  const craneSteelMat = new THREE.MeshStandardMaterial({ color: 0xd97706, roughness: 0.45, metalness: 0.65 });
  const craneDarkMat = new THREE.MeshStandardMaterial({ color: 0x1e293b, roughness: 0.52, metalness: 0.72 });
  const legGeo = new THREE.BoxGeometry(2.2, 34, 2.2);
  const boomGeo = new THREE.BoxGeometry(58, 2.4, 2.6);
  const trolleyGeo = new THREE.BoxGeometry(4.2, 1.8, 3.2);
  const cableGeo = new THREE.BoxGeometry(0.28, 12, 0.28);
  const loadGeo = new THREE.BoxGeometry(8, 3.2, 3.2);
  const loadMat = new THREE.MeshStandardMaterial({ color: 0x0284c7, roughness: 0.55, metalness: 0.35 });
  disposables.push(craneSteelMat, craneDarkMat, legGeo, boomGeo, trolleyGeo, cableGeo, loadGeo, loadMat);

  const craneCoords: [number, number][] = [
    [-645, 210],
    [-645, 310],
    [-645, 410],
  ];
  const animTrolleys: { pivot: THREE.Group; swing: THREE.Group; phase: number }[] = [];

  craneCoords.forEach(([cx, cz], idx) => {
    const cg = new THREE.Group();
    cg.position.set(cx, getGroundHeight(cx, cz), cz);
    for (const lx of [-10, 10]) {
      for (const lz of [-8, 8]) {
        const leg = new THREE.Mesh(legGeo, craneSteelMat);
        leg.position.set(lx, 17, lz);
        cg.add(leg);
      }
    }
    const boom = new THREE.Mesh(boomGeo, craneSteelMat);
    boom.position.set(-6, 35, 0);
    cg.add(boom);

    const trolley = new THREE.Group();
    trolley.position.set(0, 33.4, 0);
    const body = new THREE.Mesh(trolleyGeo, craneDarkMat);
    const swing = new THREE.Group();
    const cable = new THREE.Mesh(cableGeo, craneDarkMat);
    cable.position.y = -6;
    const load = new THREE.Mesh(loadGeo, loadMat);
    load.position.y = -12.5;
    swing.add(cable, load);
    trolley.add(body, swing);
    cg.add(trolley);
    group.add(cg);

    animTrolleys.push({ pivot: trolley, swing, phase: idx * 2.1 });
  });

  return {
    updateCranes: (elapsed: number) => {
      for (const cr of animTrolleys) {
        cr.pivot.position.x = -6 + Math.sin(elapsed * 0.24 + cr.phase) * 14;
        cr.swing.rotation.z = Math.sin(elapsed * 0.62 + cr.phase) * 0.08;
      }
    },
  };
}
