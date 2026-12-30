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
  const lampBMat = new THREE.MeshBasicMaterial({ color: 0x34d399 });
  const lampB = new THREE.Mesh(lampGeo, lampBMat);
  lampB.position.x = -5.0;
  beaconPivot.add(arm, lampA, lampB);

  towerGroup.add(shaft, cab, roof, beaconPivot);
  group.add(towerGroup);

  // Runway painted centerline & threshold piano keys along z = 480
  const markMat = new THREE.MeshBasicMaterial({ color: 0xf8fafc, transparent: true, opacity: 0.78 });
  const centerGeo = new THREE.PlaneGeometry(11, 0.7);
  for (let x = 135; x <= 440; x += 26) {
    const dash = new THREE.Mesh(centerGeo, markMat);
    dash.rotation.x = -Math.PI / 2;
    dash.position.set(x, 0.055, 480);
    group.add(dash);
  }
  const threshGeo = new THREE.PlaneGeometry(8.5, 1.3);
  for (let i = -3; i <= 3; i++) {
    const key = new THREE.Mesh(threshGeo, markMat);
    key.rotation.x = -Math.PI / 2;
    key.position.set(122, 0.056, 480 + i * 2.6);
    group.add(key);
  }

  // Sequential flashing ALS approach lights leading into runway threshold
  const alsGeo = new THREE.SphereGeometry(0.45, 6, 6);
  const alsMats: THREE.MeshBasicMaterial[] = [];
  for (let i = 0; i < 6; i++) {
    const m = new THREE.MeshBasicMaterial({ color: 0x38bdf8 });
    alsMats.push(m);
    const l = new THREE.Mesh(alsGeo, m);
    l.position.set(35 + i * 14, 0.65, 480);
    group.add(l);
  }

  // Wind sock near apron
  const sockPoleGeo = new THREE.CylinderGeometry(0.12, 0.16, 7.5, 6);
  const sockGeo = new THREE.ConeGeometry(0.55, 2.8, 8);
  const sockMat = new THREE.MeshStandardMaterial({ color: 0xf97316, roughness: 0.6 });
  const sockPole = new THREE.Mesh(sockPoleGeo, concreteMat);
  sockPole.position.set(295, 3.75, 435);
  const sockPivot = new THREE.Group();
  sockPivot.position.set(295, 7.3, 435);
  const sock = new THREE.Mesh(sockGeo, sockMat);
  sock.rotation.z = -Math.PI / 2;
  sock.position.x = 1.4;
  sockPivot.add(sock);
  group.add(sockPole, sockPivot);

  // Second slow-taxiing airliner on the apron
  const taxiJet = new THREE.Group();
  const hullMat = new THREE.MeshStandardMaterial({ color: 0xe2e8f0, roughness: 0.35, metalness: 0.45 });
  const fuseGeo = new THREE.BoxGeometry(2.6, 2.2, 22);
  const wingGeo = new THREE.BoxGeometry(24, 0.4, 4.2);
  const tailGeo = new THREE.BoxGeometry(0.45, 4.2, 3.4);
  const fuse = new THREE.Mesh(fuseGeo, hullMat);
  fuse.position.y = 2.6;
  const wings = new THREE.Mesh(wingGeo, hullMat);
  wings.position.y = 2.2;
  const tail = new THREE.Mesh(tailGeo, sockMat);
  tail.position.set(0, 4.8, 9.2);
  taxiJet.add(fuse, wings, tail);
  taxiJet.position.set(260, 0, 522);
  taxiJet.rotation.y = Math.PI / 2;
  group.add(taxiJet);

  disposables.push(
    concreteMat,
    glassMat,
    beaconMat,
    lampBMat,
    shaftGeo,
    cabGeo,
    roofGeo,
    armGeo,
    lampGeo,
    markMat,
    centerGeo,
    threshGeo,
    alsGeo,
    ...alsMats,
    sockPoleGeo,
    sockGeo,
    sockMat,
    hullMat,
    fuseGeo,
    wingGeo,
    tailGeo,
  );

  return {
    update: (elapsed: number) => {
      beaconPivot.rotation.y = elapsed * 1.45;
      const activeIdx = Math.floor(elapsed * 4.5) % alsMats.length;
      for (let i = 0; i < alsMats.length; i++) {
        alsMats[i].color.setHex(i === activeIdx ? 0xfef08a : 0x0c4a6e);
      }
      sockPivot.rotation.y = 0.2 + Math.sin(elapsed * 1.6) * 0.28;
      // Gentle taxi loop along south apron edge
      const tx = 175 + ((elapsed * 6.5) % 270);
      taxiJet.position.x = tx;
    },
  };
}
