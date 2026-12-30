import * as THREE from 'three';
import type { CityBlock } from '@/lib/data/districts';
import { populateDistrictBlock, type DistrictBuildContext } from '@/lib/game/world/districts/types';

/** Vesper International airport blocks: low-profile hangars & clear runway sightlines. */
export function buildAirportBlock(block: CityBlock, ctx: DistrictBuildContext): void {
  const isAirportStrip = block.cz > 260 && block.cx > 20;
  populateDistrictBlock(block, ctx, {
    bucket: 'harbor',
    countOverride: isAirportStrip ? 2 : undefined,
    preferBox: true,
    spireThreshold: 99,
  });
}

export interface AirportTowerHandle {
  update: (elapsed: number) => void;
}

/** Control tower with rotating aviation beacon overlooking the south-east runway. */
export function buildAirportControlTower(
  group: THREE.Group,
  disposables: { dispose: () => void }[],
): AirportTowerHandle {
  const towerGroup = new THREE.Group();
  towerGroup.position.set(360, 0, 415);

  const concreteMat = new THREE.MeshStandardMaterial({ color: 0x94a3b8, roughness: 0.72, metalness: 0.22 });
  const glassMat = new THREE.MeshStandardMaterial({
    color: 0x38bdf8,
    emissive: 0x0ea5e9,
    emissiveIntensity: 0.45,
    roughness: 0.14,
    metalness: 0.85,
  });
  const beaconMat = new THREE.MeshBasicMaterial({ color: 0xfde047 });

  const shaftGeo = new THREE.CylinderGeometry(4.2, 5.8, 34, 8);
  const cabGeo = new THREE.CylinderGeometry(8.5, 6.2, 7.5, 8);
  const roofGeo = new THREE.CylinderGeometry(9.2, 8.6, 1.4, 8);
  const armGeo = new THREE.BoxGeometry(10, 0.7, 0.7);
  const lampGeo = new THREE.SphereGeometry(0.95, 8, 8);

  const shaft = new THREE.Mesh(shaftGeo, concreteMat);
  shaft.position.y = 17;
  const cab = new THREE.Mesh(cabGeo, glassMat);
  cab.position.y = 37.5;
  const roof = new THREE.Mesh(roofGeo, concreteMat);
  roof.position.y = 42;

  const beaconPivot = new THREE.Group();
  beaconPivot.position.y = 44.5;
  const arm = new THREE.Mesh(armGeo, concreteMat);
  const lampA = new THREE.Mesh(lampGeo, beaconMat);
  lampA.position.x = 5.0;
  const lampB = new THREE.Mesh(lampGeo, new THREE.MeshBasicMaterial({ color: 0x34d399 }));
  lampB.position.x = -5.0;
  beaconPivot.add(arm, lampA, lampB);

  towerGroup.add(shaft, cab, roof, beaconPivot);
  group.add(towerGroup);
  disposables.push(concreteMat, glassMat, beaconMat, shaftGeo, cabGeo, roofGeo, armGeo, lampGeo);

  return {
    update: (elapsed: number) => {
      beaconPivot.rotation.y = elapsed * 1.45;
    },
  };
}
