import * as THREE from 'three';
import { getGroundHeight, type CityBlock } from '@/lib/data/districts';
import { populateDistrictBlock, type DistrictBuildContext } from '@/lib/game/world/districts/types';

/** Meridian Coast waterfront district: bright sculpted coastal towers. */
export function buildMeridianCoastBlock(block: CityBlock, ctx: DistrictBuildContext): void {
  populateDistrictBlock(block, ctx, {
    bucket: 'coast',
    spireThreshold: 70,
  });
}

export interface MeridianCoastLandmarksHandle {
  update: (elapsed: number) => void;
}

/**
 * Adds Meridian Coast waterfront landmarks: boardwalk promenade, beach sand skirt,
 * swaying instanced palm trees, and illuminated marina pier with moored boats.
 */
export function buildMeridianCoastLandmarks(
  group: THREE.Group,
  disposables: { dispose: () => void }[],
): MeridianCoastLandmarksHandle {
  const coastGroup = new THREE.Group();

  const woodMat = new THREE.MeshStandardMaterial({ color: 0x7c5c3e, roughness: 0.85, metalness: 0.05 });
  const sandMat = new THREE.MeshStandardMaterial({ color: 0xd6c39c, roughness: 0.95, metalness: 0.02 });
  const lampMat = new THREE.MeshBasicMaterial({ color: 0xfde68a });
  const boatHullMat = new THREE.MeshStandardMaterial({ color: 0xf1f5f9, roughness: 0.32, metalness: 0.18 });
  const trunkMat = new THREE.MeshStandardMaterial({ color: 0x5c4033, roughness: 0.9 });
  const frondMat = new THREE.MeshStandardMaterial({ color: 0x15803d, roughness: 0.72, side: THREE.DoubleSide });

  // 1. Coastal beach sand skirt along the eastern bayfront outside road seawall
  const sandGeo = new THREE.BoxGeometry(26, 0.35, 760);
  const sand = new THREE.Mesh(sandGeo, sandMat);
  sand.position.set(702, -0.05, -20);
  coastGroup.add(sand);

  // 2. Elevated coastal boardwalk promenade
  const walkGeo = new THREE.BoxGeometry(10, 0.45, 580);
  const walk = new THREE.Mesh(walkGeo, woodMat);
  walk.position.set(686, 0.25, -20);
  coastGroup.add(walk);

  // Warm promenade lantern posts
  const postGeo = new THREE.CylinderGeometry(0.14, 0.18, 4.2, 6);
  const bulbGeo = new THREE.SphereGeometry(0.32, 6, 6);
  for (let z = -280; z <= 240; z += 48) {
    const gy = getGroundHeight(682, z);
    const post = new THREE.Mesh(postGeo, trunkMat);
    post.position.set(682, gy + 2.35, z);
    const bulb = new THREE.Mesh(bulbGeo, lampMat);
    bulb.position.set(682, gy + 4.55, z);
    coastGroup.add(post, bulb);
  }

  // 3. Illuminated marina pier extending east into Vesper Bay with moored boats
  const pierGeo = new THREE.BoxGeometry(58, 0.55, 8.5);
  const pier = new THREE.Mesh(pierGeo, woodMat);
  pier.position.set(745, 0.4, -40);
  coastGroup.add(pier);

  const hullGeo = new THREE.BoxGeometry(10, 1.4, 3.8);
  const cabinGeo = new THREE.BoxGeometry(4.2, 1.1, 2.6);
  const boats: THREE.Group[] = [];
  for (let i = 0; i < 4; i++) {
    const boat = new THREE.Group();
    const hull = new THREE.Mesh(hullGeo, boatHullMat);
    const cabin = new THREE.Mesh(cabinGeo, lampMat);
    cabin.position.set(-1.2, 1.1, 0);
    boat.add(hull, cabin);
    const side = i % 2 === 0 ? -9 : 9;
    boat.position.set(732 + Math.floor(i / 2) * 22, 0.1, -40 + side);
    boat.rotation.y = i % 2 === 0 ? 0.08 : -0.06;
    boats.push(boat);
    coastGroup.add(boat);
  }

  // 4. Swaying instanced palm trees lining the bayfront
  const palmCount = 22;
  const trunkGeo = new THREE.CylinderGeometry(0.22, 0.38, 10.5, 6);
  const frondGeo = new THREE.ConeGeometry(3.2, 2.8, 5);
  const trunks = new THREE.InstancedMesh(trunkGeo, trunkMat, palmCount);
  const fronds = new THREE.InstancedMesh(frondGeo, frondMat, palmCount);
  const dummy = new THREE.Object3D();
  const palmBase: { x: number; y: number; z: number; phase: number }[] = [];

  for (let i = 0; i < palmCount; i++) {
    const px = 678 + (i % 2) * 14;
    const pz = -310 + i * 28;
    const py = getGroundHeight(px, pz);
    palmBase.push({ x: px, y: py, z: pz, phase: i * 0.65 });
    dummy.position.set(px, py + 5.2, pz);
    dummy.rotation.set(0, i * 0.5, 0.06);
    dummy.updateMatrix();
    trunks.setMatrixAt(i, dummy.matrix);
    dummy.position.set(px + 0.35, py + 10.8, pz);
    dummy.rotation.set(Math.PI, i * 0.5, 0.08);
    dummy.updateMatrix();
    fronds.setMatrixAt(i, dummy.matrix);
  }
  trunks.instanceMatrix.needsUpdate = true;
  fronds.instanceMatrix.needsUpdate = true;
  coastGroup.add(trunks, fronds);

  group.add(coastGroup);
  disposables.push(
    woodMat,
    sandMat,
    lampMat,
    boatHullMat,
    trunkMat,
    frondMat,
    sandGeo,
    walkGeo,
    postGeo,
    bulbGeo,
    pierGeo,
    hullGeo,
    cabinGeo,
    trunkGeo,
    frondGeo,
  );

  return {
    update: (elapsed: number) => {
      for (let i = 0; i < boats.length; i++) {
        boats[i].position.y = 0.08 + Math.sin(elapsed * 1.4 + i * 1.7) * 0.16;
        boats[i].rotation.z = Math.sin(elapsed * 1.1 + i * 2.1) * 0.04;
      }
      for (let i = 0; i < palmCount; i++) {
        const pb = palmBase[i];
        const sway = Math.sin(elapsed * 1.3 + pb.phase) * 0.08;
        dummy.position.set(pb.x + 0.35 + sway * 4, pb.y + 10.8, pb.z);
        dummy.rotation.set(Math.PI, pb.phase, sway);
        dummy.updateMatrix();
        fronds.setMatrixAt(i, dummy.matrix);
      }
      fronds.instanceMatrix.needsUpdate = true;
    },
  };
}
