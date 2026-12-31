import * as THREE from 'three';
import { getGroundHeight, ROAD_GRID_LINES, ROAD_WIDTH } from '@/lib/data/districts';
import { createLampHaloTexture, createLightShaftTexture, createUnderglowTexture } from '@/lib/game/textures';
import type { ColliderAABB } from '@/lib/game/physics';

export interface StreetFurnitureHandle {
  bulbMat: THREE.MeshBasicMaterial;
  halos: THREE.InstancedMesh;
  shaftsA: THREE.InstancedMesh;
  shaftsB: THREE.InstancedMesh;
  pools: THREE.InstancedMesh;
  shelterAdMat: THREE.MeshBasicMaterial;
}

/**
 * Builds cobra-head LED streetlamps with soft wet-asphalt pools, corner
 * bollards (with low colliders that never block tall police LOS), bus shelters,
 * benches, litter bins, and fire hydrants.
 */
export function buildStreetFurniture(
  group: THREE.Group,
  colliders: ColliderAABB[],
  awningMat: THREE.MeshStandardMaterial,
  disposables: { dispose: () => void }[],
): StreetFurnitureHandle {
  const dummy = new THREE.Object3D();
  const tmpColor = new THREE.Color();

  const lampPositions: { x: number; z: number; rotY: number; color: string }[] = [];
  for (const line of ROAD_GRID_LINES) {
    for (let d = -660; d <= 660; d += 76) {
      if (ROAD_GRID_LINES.some((cross) => Math.abs(d - cross) < 22)) continue;
      lampPositions.push({ x: line - ROAD_WIDTH * 0.5 - 1.3, z: d, rotY: 0, color: '#cfe8ff' });
      lampPositions.push({ x: line + ROAD_WIDTH * 0.5 + 1.3, z: d, rotY: Math.PI, color: '#ffe4b5' });
    }
  }
  const poleGeo = new THREE.CylinderGeometry(0.11, 0.18, 9.2, 8);
  const armGeo = new THREE.BoxGeometry(2.6, 0.12, 0.16);
  const poleMat = new THREE.MeshStandardMaterial({ color: 0x263142, roughness: 0.4, metalness: 0.85 });
  const bulbGeo = new THREE.BoxGeometry(1.15, 0.16, 0.42);
  const bulbMat = new THREE.MeshBasicMaterial({ color: 0xffffff });
  const haloTex = createLampHaloTexture();
  const shaftTex = createLightShaftTexture();
  const poolTex = createUnderglowTexture();

  const haloGeo = new THREE.PlaneGeometry(4.8, 4.8);
  const haloMat = new THREE.MeshBasicMaterial({
    map: haloTex,
    color: 0xffffff,
    transparent: true,
    opacity: 0.55,
    depthWrite: false,
    side: THREE.DoubleSide,
    blending: THREE.AdditiveBlending,
  });
  const shaftGeo = new THREE.PlaneGeometry(5.6, 8.6);
  const shaftMat = new THREE.MeshBasicMaterial({
    map: shaftTex,
    color: 0xffffff,
    transparent: true,
    opacity: 0.18,
    depthWrite: false,
    side: THREE.DoubleSide,
    blending: THREE.AdditiveBlending,
  });
  const poolGeo = new THREE.PlaneGeometry(24, 24);
  const poolMat = new THREE.MeshBasicMaterial({
    map: poolTex,
    color: 0xffffff,
    transparent: true,
    opacity: 0.14,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
  });

  const poles = new THREE.InstancedMesh(poleGeo, poleMat, lampPositions.length);
  const arms = new THREE.InstancedMesh(armGeo, poleMat, lampPositions.length);
  const bulbs = new THREE.InstancedMesh(bulbGeo, bulbMat, lampPositions.length);
  const halos = new THREE.InstancedMesh(haloGeo, haloMat, lampPositions.length);
  const shaftsA = new THREE.InstancedMesh(shaftGeo, shaftMat, lampPositions.length);
  const shaftsB = new THREE.InstancedMesh(shaftGeo, shaftMat, lampPositions.length);
  const pools = new THREE.InstancedMesh(poolGeo, poolMat, lampPositions.length);

  for (let i = 0; i < lampPositions.length; i++) {
    const lp = lampPositions[i];
    const dir = lp.rotY === 0 ? 1 : -1;
    const gy = getGroundHeight(lp.x, lp.z);

    dummy.rotation.set(0, lp.rotY, 0);
    dummy.scale.set(1, 1, 1);
    dummy.position.set(lp.x, gy + 4.6, lp.z);
    dummy.updateMatrix();
    poles.setMatrixAt(i, dummy.matrix);

    dummy.position.set(lp.x + dir * 1.2, gy + 9.15, lp.z);
    dummy.rotation.set(0, 0, dir * -0.14);
    dummy.updateMatrix();
    arms.setMatrixAt(i, dummy.matrix);

    dummy.position.set(lp.x + dir * 2.25, gy + 9.0, lp.z);
    dummy.rotation.set(0, 0, 0);
    dummy.updateMatrix();
    bulbs.setMatrixAt(i, dummy.matrix);
    tmpColor.set(lp.color).multiplyScalar(1.4);
    bulbs.setColorAt(i, tmpColor);

    dummy.position.set(lp.x + dir * 2.25, gy + 8.95, lp.z);
    dummy.updateMatrix();
    halos.setMatrixAt(i, dummy.matrix);
    tmpColor.set(lp.color);
    halos.setColorAt(i, tmpColor);

    dummy.position.set(lp.x + dir * 2.4, gy + 4.8, lp.z);
    dummy.updateMatrix();
    shaftsA.setMatrixAt(i, dummy.matrix);
    shaftsA.setColorAt(i, tmpColor);

    dummy.rotation.set(0, Math.PI / 2, 0);
    dummy.updateMatrix();
    shaftsB.setMatrixAt(i, dummy.matrix);
    shaftsB.setColorAt(i, tmpColor);

    const pgy = getGroundHeight(lp.x + dir * 4.6, lp.z);
    dummy.position.set(lp.x + dir * 4.6, pgy + 0.044, lp.z);
    dummy.rotation.set(-Math.PI / 2, 0, 0);
    dummy.updateMatrix();
    pools.setMatrixAt(i, dummy.matrix);
    pools.setColorAt(i, tmpColor);
  }
  for (const im of [poles, arms, bulbs, halos, shaftsA, shaftsB, pools]) {
    im.instanceMatrix.needsUpdate = true;
    if (im.instanceColor) im.instanceColor.needsUpdate = true;
    group.add(im);
  }

  // Corner protective bollards
  const bollardGeo = new THREE.CylinderGeometry(0.11, 0.13, 1.05, 8);
  const bollardMat = new THREE.MeshStandardMaterial({ color: 0x3f4a5c, roughness: 0.4, metalness: 0.8 });
  const bollardCoords: [number, number][] = [];
  for (const ix of ROAD_GRID_LINES) {
    for (const iz of ROAD_GRID_LINES) {
      if (Math.abs(ix) === 480 || Math.abs(iz) === 480) continue;
      for (const sx of [-1, 1]) {
        for (const sz of [-1, 1]) {
          bollardCoords.push([ix + sx * (ROAD_WIDTH * 0.5 + 1.4), iz + sz * (ROAD_WIDTH * 0.5 + 1.4)]);
          bollardCoords.push([ix + sx * (ROAD_WIDTH * 0.5 + 3.2), iz + sz * (ROAD_WIDTH * 0.5 + 1.4)]);
          bollardCoords.push([ix + sx * (ROAD_WIDTH * 0.5 + 1.4), iz + sz * (ROAD_WIDTH * 0.5 + 3.2)]);
        }
      }
    }
  }
  const bollards = new THREE.InstancedMesh(bollardGeo, bollardMat, bollardCoords.length);
  for (let i = 0; i < bollardCoords.length; i++) {
    const [bx, bz] = bollardCoords[i];
    dummy.position.set(bx, getGroundHeight(bx, bz) + 0.65, bz);
    dummy.rotation.set(0, 0, 0);
    dummy.scale.set(1, 1, 1);
    dummy.updateMatrix();
    bollards.setMatrixAt(i, dummy.matrix);
    colliders.push({
      minX: bx - 0.22,
      maxX: bx + 0.22,
      minZ: bz - 0.22,
      maxZ: bz + 0.22,
      height: 1.05,
    });
  }
  bollards.instanceMatrix.needsUpdate = true;
  group.add(bollards);

  // Bus shelters
  const shelterCoords: { x: number; z: number; rotY: number }[] = [];
  for (const line of [-240, 0, 240]) {
    for (const d of [-360, -120, 120, 360]) {
      shelterCoords.push({ x: line - ROAD_WIDTH * 0.5 - 2.6, z: d, rotY: Math.PI / 2 });
      shelterCoords.push({ x: line + ROAD_WIDTH * 0.5 + 2.6, z: d + 40, rotY: -Math.PI / 2 });
    }
  }
  const shelterRoofMat = new THREE.MeshStandardMaterial({ color: 0x263142, roughness: 0.35, metalness: 0.85 });
  const shelterAdMat = new THREE.MeshBasicMaterial({ color: 0xfde68a });
  const srGeo = new THREE.BoxGeometry(5.2, 0.22, 2.2);
  const sbGeo = new THREE.BoxGeometry(4.8, 2.7, 0.14);
  const saGeo = new THREE.BoxGeometry(1.15, 1.9, 0.22);
  const shelterRoofs = new THREE.InstancedMesh(srGeo, shelterRoofMat, shelterCoords.length);
  const shelterBacks = new THREE.InstancedMesh(sbGeo, awningMat, shelterCoords.length);
  const shelterAds = new THREE.InstancedMesh(saGeo, shelterAdMat, shelterCoords.length);
  for (let i = 0; i < shelterCoords.length; i++) {
    const sh = shelterCoords[i];
    const gy = getGroundHeight(sh.x, sh.z);
    dummy.rotation.set(0, sh.rotY, 0);
    dummy.scale.set(1, 1, 1);
    dummy.position.set(sh.x, gy + 2.95, sh.z);
    dummy.updateMatrix();
    shelterRoofs.setMatrixAt(i, dummy.matrix);
    dummy.position.set(sh.x, gy + 1.5, sh.z);
    dummy.updateMatrix();
    shelterBacks.setMatrixAt(i, dummy.matrix);
    dummy.position.set(sh.x + (sh.rotY > 0 ? -0.4 : 0.4), gy + 1.55, sh.z);
    dummy.updateMatrix();
    shelterAds.setMatrixAt(i, dummy.matrix);
  }
  shelterRoofs.instanceMatrix.needsUpdate = true;
  shelterBacks.instanceMatrix.needsUpdate = true;
  shelterAds.instanceMatrix.needsUpdate = true;
  group.add(shelterRoofs, shelterBacks, shelterAds);

  // Benches, litter bins & fire hydrants
  const benchGeo = new THREE.BoxGeometry(1.9, 0.14, 0.56);
  const benchBackGeo = new THREE.BoxGeometry(1.9, 0.44, 0.08);
  const benchMat = new THREE.MeshStandardMaterial({ color: 0x4b3b2c, roughness: 0.76, metalness: 0.08 });
  const binGeo = new THREE.CylinderGeometry(0.28, 0.24, 0.92, 10);
  const binMat = new THREE.MeshStandardMaterial({ color: 0x2b3440, roughness: 0.45, metalness: 0.78 });
  const hydrantGeo = new THREE.CylinderGeometry(0.16, 0.2, 0.85, 8);
  const hydrantCapGeo = new THREE.SphereGeometry(0.18, 8, 6);
  const hydrantMat = new THREE.MeshStandardMaterial({ color: 0xb91c1c, roughness: 0.38, metalness: 0.25 });

  const benches = new THREE.InstancedMesh(benchGeo, benchMat, shelterCoords.length);
  const benchBacks = new THREE.InstancedMesh(benchBackGeo, benchMat, shelterCoords.length);
  const bins = new THREE.InstancedMesh(binGeo, binMat, shelterCoords.length);
  for (let i = 0; i < shelterCoords.length; i++) {
    const sh = shelterCoords[i];
    const sideOff = sh.rotY > 0 ? 1 : -1;
    const gyB = getGroundHeight(sh.x + sideOff * 0.2, sh.z + 4.0);
    const gyBin = getGroundHeight(sh.x + sideOff * 0.15, sh.z - 4.0);
    dummy.rotation.set(0, sh.rotY, 0);
    dummy.scale.set(1, 1, 1);
    dummy.position.set(sh.x + sideOff * 0.2, gyB + 0.68, sh.z + 4.0);
    dummy.updateMatrix();
    benches.setMatrixAt(i, dummy.matrix);
    dummy.position.set(sh.x - sideOff * 0.05, gyB + 0.96, sh.z + 4.0);
    dummy.updateMatrix();
    benchBacks.setMatrixAt(i, dummy.matrix);
    dummy.rotation.set(0, 0, 0);
    dummy.position.set(sh.x + sideOff * 0.15, gyBin + 0.72, sh.z - 4.0);
    dummy.updateMatrix();
    bins.setMatrixAt(i, dummy.matrix);
  }
  for (const im of [benches, benchBacks, bins]) {
    im.instanceMatrix.needsUpdate = true;
    group.add(im);
  }

  const hydrantCoords: [number, number][] = [];
  for (const ix of ROAD_GRID_LINES) {
    for (const iz of ROAD_GRID_LINES) {
      if (Math.abs(ix) === 480 || Math.abs(iz) === 480) continue;
      hydrantCoords.push([ix + ROAD_WIDTH * 0.5 + 2.1, iz + ROAD_WIDTH * 0.5 + 5.6]);
      hydrantCoords.push([ix - ROAD_WIDTH * 0.5 - 2.1, iz - ROAD_WIDTH * 0.5 - 5.6]);
    }
  }
  const hydrants = new THREE.InstancedMesh(hydrantGeo, hydrantMat, hydrantCoords.length);
  const hydrantCaps = new THREE.InstancedMesh(hydrantCapGeo, hydrantMat, hydrantCoords.length);
  for (let i = 0; i < hydrantCoords.length; i++) {
    const [hx, hz] = hydrantCoords[i];
    const gy = getGroundHeight(hx, hz);
    dummy.rotation.set(0, 0, 0);
    dummy.scale.set(1, 1, 1);
    dummy.position.set(hx, gy + 0.68, hz);
    dummy.updateMatrix();
    hydrants.setMatrixAt(i, dummy.matrix);
    dummy.position.set(hx, gy + 1.12, hz);
    dummy.updateMatrix();
    hydrantCaps.setMatrixAt(i, dummy.matrix);
  }
  hydrants.instanceMatrix.needsUpdate = true;
  hydrantCaps.instanceMatrix.needsUpdate = true;
  group.add(hydrants, hydrantCaps);

  disposables.push(
    poleGeo,
    armGeo,
    poleMat,
    bulbGeo,
    bulbMat,
    haloTex,
    shaftTex,
    poolTex,
    haloGeo,
    haloMat,
    shaftGeo,
    shaftMat,
    poolGeo,
    poolMat,
    bollardGeo,
    bollardMat,
    shelterRoofMat,
    shelterAdMat,
    srGeo,
    sbGeo,
    saGeo,
    benchGeo,
    benchBackGeo,
    benchMat,
    binGeo,
    binMat,
    hydrantGeo,
    hydrantCapGeo,
    hydrantMat,
  );

  return { bulbMat, halos, shaftsA, shaftsB, pools, shelterAdMat };
}
