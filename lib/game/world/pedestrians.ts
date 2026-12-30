import * as THREE from 'three';
import { ROAD_GRID_LINES, ROAD_WIDTH } from '@/lib/data/districts';
import { createContactShadowTexture } from '@/lib/game/textures';

interface PedestrianState {
  x: number;
  z: number;
  axis: 'x' | 'z';
  dir: 1 | -1;
  speed: number;
  phase: number;
  minBound: number;
  maxBound: number;
}

/**
 * Instanced articulated walking pedestrians along city sidewalks with
 * distance-based matrix culling to keep CPU/GPU overhead minimal.
 */
export function buildPedestrians(
  group: THREE.Group,
  rand: () => number,
  disposables: { dispose: () => void }[],
): (dt: number, elapsed: number, camX?: number, camZ?: number) => void {
  const peds: PedestrianState[] = [];
  for (const line of [-240, 0, 240]) {
    for (let z = -430; z <= 430; z += 34) {
      if (ROAD_GRID_LINES.some((cross) => Math.abs(z - cross) < 19)) continue;
      for (const side of [-1, 1]) {
        if (rand() > 0.68) continue;
        const laneX = line + side * (ROAD_WIDTH * 0.5 + 3.0 + rand() * 1.4);
        peds.push({
          x: laneX,
          z: z + (rand() - 0.5) * 12,
          axis: 'z',
          dir: rand() > 0.5 ? 1 : -1,
          speed: 1.35 + rand() * 0.65,
          phase: rand() * Math.PI * 2,
          minBound: -440,
          maxBound: 440,
        });
      }
    }
    for (let x = -430; x <= 430; x += 48) {
      if (ROAD_GRID_LINES.some((cross) => Math.abs(x - cross) < 19)) continue;
      for (const side of [-1, 1]) {
        if (rand() > 0.55) continue;
        const laneZ = line + side * (ROAD_WIDTH * 0.5 + 3.0 + rand() * 1.4);
        peds.push({
          x: x + (rand() - 0.5) * 14,
          z: laneZ,
          axis: 'x',
          dir: rand() > 0.5 ? 1 : -1,
          speed: 1.3 + rand() * 0.7,
          phase: rand() * Math.PI * 2,
          minBound: -440,
          maxBound: 440,
        });
      }
    }
  }

  const pedCount = peds.length;
  const pedShadowTex = createContactShadowTexture();
  const pedHeadGeo = new THREE.SphereGeometry(0.135, 10, 10);
  const pedHairGeo = new THREE.SphereGeometry(0.145, 10, 6, 0, Math.PI * 2, 0, Math.PI * 0.56);
  const pedTorsoGeo = new THREE.CapsuleGeometry(0.155, 0.34, 4, 8);
  const pedLegGeo = new THREE.CapsuleGeometry(0.068, 0.54, 4, 8);
  const pedArmGeo = new THREE.CapsuleGeometry(0.052, 0.38, 4, 8);
  const pedShadowGeo = new THREE.PlaneGeometry(0.95, 0.95);
  const pedSkinMat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.72 });
  const pedHairMat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.85 });
  const pedShirtMat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.8 });
  const pedPantsMat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.88 });
  const pedShadowMat = new THREE.MeshBasicMaterial({
    map: pedShadowTex,
    transparent: true,
    opacity: 0.55,
    depthWrite: false,
  });
  disposables.push(
    pedShadowTex,
    pedHeadGeo,
    pedHairGeo,
    pedTorsoGeo,
    pedLegGeo,
    pedArmGeo,
    pedShadowGeo,
    pedSkinMat,
    pedHairMat,
    pedShirtMat,
    pedPantsMat,
    pedShadowMat,
  );

  const pedHeads = new THREE.InstancedMesh(pedHeadGeo, pedSkinMat, pedCount);
  const pedHair = new THREE.InstancedMesh(pedHairGeo, pedHairMat, pedCount);
  const pedTorsos = new THREE.InstancedMesh(pedTorsoGeo, pedShirtMat, pedCount);
  const pedLegsL = new THREE.InstancedMesh(pedLegGeo, pedPantsMat, pedCount);
  const pedLegsR = new THREE.InstancedMesh(pedLegGeo, pedPantsMat, pedCount);
  const pedArmsL = new THREE.InstancedMesh(pedArmGeo, pedShirtMat, pedCount);
  const pedArmsR = new THREE.InstancedMesh(pedArmGeo, pedShirtMat, pedCount);
  const pedShadows = new THREE.InstancedMesh(pedShadowGeo, pedShadowMat, pedCount);

  const tmpColor = new THREE.Color();
  const skinPalette = [0xf2c9a5, 0xe0ac82, 0xc68652, 0x8d5524, 0xf6d5b8, 0xa86b3c];
  const hairPalette = [0x1c1917, 0x3b2a1e, 0x6b4f35, 0x926b3f, 0x262626, 0x52525b];
  const shirtPalette = [0xb91c1c, 0x0369a1, 0xf1f5f9, 0x047857, 0xd97706, 0x4338ca, 0x334155, 0x1e293b, 0xcbd5e1];
  const pantsPalette = [0x1e293b, 0x334155, 0x3b4d63, 0x475569, 0x262626, 0x5c5346];
  for (let i = 0; i < pedCount; i++) {
    tmpColor.setHex(skinPalette[i % skinPalette.length]);
    pedHeads.setColorAt(i, tmpColor);
    tmpColor.setHex(hairPalette[(i * 7) % hairPalette.length]);
    pedHair.setColorAt(i, tmpColor);
    tmpColor.setHex(shirtPalette[(i * 3) % shirtPalette.length]);
    pedTorsos.setColorAt(i, tmpColor);
    pedArmsL.setColorAt(i, tmpColor);
    pedArmsR.setColorAt(i, tmpColor);
    tmpColor.setHex(pantsPalette[(i * 5) % pantsPalette.length]);
    pedLegsL.setColorAt(i, tmpColor);
    pedLegsR.setColorAt(i, tmpColor);
  }
  const allMeshes = [pedHeads, pedHair, pedTorsos, pedLegsL, pedLegsR, pedArmsL, pedArmsR, pedShadows];
  for (const im of allMeshes) {
    if (im.instanceColor) im.instanceColor.needsUpdate = true;
    im.frustumCulled = false;
    group.add(im);
  }

  const pedDummy = new THREE.Object3D();
  const PED_ACTIVE_RADIUS_SQ = 175 * 175;
  const updatePedestrians = (dt: number, elapsed: number, camX?: number, camZ?: number) => {
    const cull = typeof camX === 'number' && typeof camZ === 'number';
    let anyUpdated = false;
    for (let i = 0; i < pedCount; i++) {
      const p = peds[i];
      if (dt > 0) {
        if (p.axis === 'z') {
          p.z += p.dir * p.speed * dt;
          if (p.z > p.maxBound) p.dir = -1;
          else if (p.z < p.minBound) p.dir = 1;
        } else {
          p.x += p.dir * p.speed * dt;
          if (p.x > p.maxBound) p.dir = -1;
          else if (p.x < p.minBound) p.dir = 1;
        }
      }
      if (cull) {
        const dx = p.x - camX;
        const dz = p.z - camZ;
        if (dx * dx + dz * dz > PED_ACTIVE_RADIUS_SQ) continue;
      }
      anyUpdated = true;
      const stride = Math.sin(elapsed * 5.2 + p.phase) * 0.42;
      const bob = Math.abs(Math.sin(elapsed * 5.2 + p.phase)) * 0.035;
      const yaw = p.axis === 'z' ? (p.dir === 1 ? 0 : Math.PI) : p.dir === 1 ? Math.PI / 2 : -Math.PI / 2;
      const rx = Math.cos(yaw);
      const rz = -Math.sin(yaw);

      const baseY = 0.26;
      pedDummy.scale.set(1, 1, 1);

      pedDummy.position.set(p.x, baseY + 0.015, p.z);
      pedDummy.rotation.set(-Math.PI / 2, 0, 0);
      pedDummy.updateMatrix();
      pedShadows.setMatrixAt(i, pedDummy.matrix);

      pedDummy.position.set(p.x, baseY + 1.56 + bob, p.z);
      pedDummy.rotation.set(0, yaw, 0);
      pedDummy.updateMatrix();
      pedHeads.setMatrixAt(i, pedDummy.matrix);

      pedDummy.position.set(p.x, baseY + 1.59 + bob, p.z);
      pedDummy.updateMatrix();
      pedHair.setMatrixAt(i, pedDummy.matrix);

      pedDummy.position.set(p.x, baseY + 1.12 + bob, p.z);
      pedDummy.scale.set(1.22, 1.0, 0.85);
      pedDummy.updateMatrix();
      pedTorsos.setMatrixAt(i, pedDummy.matrix);
      pedDummy.scale.set(1, 1, 1);

      pedDummy.position.set(p.x - rx * 0.095, baseY + 0.43, p.z - rz * 0.095);
      pedDummy.rotation.set(stride, yaw, 0);
      pedDummy.updateMatrix();
      pedLegsL.setMatrixAt(i, pedDummy.matrix);

      pedDummy.position.set(p.x + rx * 0.095, baseY + 0.43, p.z + rz * 0.095);
      pedDummy.rotation.set(-stride, yaw, 0);
      pedDummy.updateMatrix();
      pedLegsR.setMatrixAt(i, pedDummy.matrix);

      pedDummy.position.set(p.x - rx * 0.245, baseY + 1.09 + bob, p.z - rz * 0.245);
      pedDummy.rotation.set(-stride * 0.78, yaw, 0);
      pedDummy.updateMatrix();
      pedArmsL.setMatrixAt(i, pedDummy.matrix);

      pedDummy.position.set(p.x + rx * 0.245, baseY + 1.09 + bob, p.z + rz * 0.245);
      pedDummy.rotation.set(stride * 0.78, yaw, 0);
      pedDummy.updateMatrix();
      pedArmsR.setMatrixAt(i, pedDummy.matrix);
    }
    if (anyUpdated) {
      for (const im of allMeshes) im.instanceMatrix.needsUpdate = true;
    }
  };
  updatePedestrians(0, 0);
  return updatePedestrians;
}
