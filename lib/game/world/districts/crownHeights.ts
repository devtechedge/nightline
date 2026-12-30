import * as THREE from 'three';
import { getGroundHeight, type CityBlock } from '@/lib/data/districts';
import { populateDistrictBlock, type DistrictBuildContext } from '@/lib/game/world/districts/types';

/** Crown Heights hillside district: terraced residences and scenic lookout ridges. */
export function buildCrownHeightsBlock(block: CityBlock, ctx: DistrictBuildContext): void {
  populateDistrictBlock(block, ctx, {
    bucket: 'mountain',
    spireThreshold: 80,
  });
}

/**
 * Adds Crown Heights landmarks: glowing hilltop observatory dome, terraced
 * hillside retaining walls, and cliffside chevron warning guardrails.
 */
export function buildCrownHeightsLandmarks(
  group: THREE.Group,
  disposables: { dispose: () => void }[],
): void {
  const crownGroup = new THREE.Group();

  const stoneMat = new THREE.MeshStandardMaterial({ color: 0x475569, roughness: 0.88, metalness: 0.12 });
  const domeMat = new THREE.MeshStandardMaterial({
    color: 0xe2e8f0,
    emissive: 0x38bdf8,
    emissiveIntensity: 0.18,
    roughness: 0.25,
    metalness: 0.72,
  });
  const slitMat = new THREE.MeshBasicMaterial({ color: 0xfb7185 });
  const railMat = new THREE.MeshStandardMaterial({ color: 0x94a3b8, roughness: 0.45, metalness: 0.65 });
  const chevronMat = new THREE.MeshBasicMaterial({ color: 0xf59e0b });

  // 1. Glowing hilltop observatory dome overlooking Crown Heights ridge
  const ox = -555;
  const oz = -555;
  const oy = getGroundHeight(ox, oz);
  const obsGroup = new THREE.Group();
  obsGroup.position.set(ox, oy, oz);

  const terraceGeo = new THREE.CylinderGeometry(24, 28, 3.2, 16);
  const terrace = new THREE.Mesh(terraceGeo, stoneMat);
  terrace.position.y = 1.2;
  const baseGeo = new THREE.CylinderGeometry(12, 13.5, 9, 16);
  const base = new THREE.Mesh(baseGeo, stoneMat);
  base.position.y = 6.5;
  const domeGeo = new THREE.SphereGeometry(12.2, 20, 12, 0, Math.PI * 2, 0, Math.PI * 0.52);
  const dome = new THREE.Mesh(domeGeo, domeMat);
  dome.position.y = 10.6;
  const slitGeo = new THREE.BoxGeometry(2.2, 9.5, 25);
  const slit = new THREE.Mesh(slitGeo, slitMat);
  slit.position.set(0, 15.2, 0);
  obsGroup.add(terrace, base, dome, slit);
  crownGroup.add(obsGroup);

  // 2. Terraced hillside stone retaining walls
  const wallGeo = new THREE.BoxGeometry(46, 4.4, 2.2);
  const wallCoords: [number, number, number][] = [
    [-360, -340, 0.12],
    [-400, -400, -0.08],
    [-320, -430, Math.PI * 0.48],
    [-535, -360, Math.PI * 0.5],
  ];
  for (const [wx, wz, rot] of wallCoords) {
    const wy = getGroundHeight(wx, wz);
    const wall = new THREE.Mesh(wallGeo, stoneMat);
    wall.position.set(wx, wy + 1.8, wz);
    wall.rotation.y = rot;
    crownGroup.add(wall);
  }

  // 3. Cliffside guardrails with glowing chevron warnings along the NW switchback
  const postGeo = new THREE.BoxGeometry(0.28, 1.3, 0.28);
  const railGeo = new THREE.BoxGeometry(10.5, 0.35, 0.2);
  const chevGeo = new THREE.BoxGeometry(1.1, 0.8, 0.26);
  for (let i = 0; i < 10; i++) {
    const gx = -500 + i * 11;
    const gz = -496;
    const gy = getGroundHeight(gx, gz);
    const post = new THREE.Mesh(postGeo, railMat);
    post.position.set(gx, gy + 0.65, gz);
    const rail = new THREE.Mesh(railGeo, railMat);
    rail.position.set(gx + 5, gy + 0.95, gz);
    crownGroup.add(post, rail);
    if (i % 2 === 0) {
      const chev = new THREE.Mesh(chevGeo, chevronMat);
      chev.position.set(gx, gy + 1.45, gz);
      crownGroup.add(chev);
    }
  }

  group.add(crownGroup);
  disposables.push(
    stoneMat,
    domeMat,
    slitMat,
    railMat,
    chevronMat,
    terraceGeo,
    baseGeo,
    domeGeo,
    slitGeo,
    wallGeo,
    postGeo,
    railGeo,
    chevGeo,
  );
}
