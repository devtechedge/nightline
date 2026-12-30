import * as THREE from 'three';

export interface SkylineHandle {
  skyTowerMat: THREE.MeshStandardMaterial;
  bridgeSteelMat: THREE.MeshStandardMaterial;
  bridgeDeckLightMat: THREE.MeshBasicMaterial;
}

/**
 * Distant metropolitan skyline silhouette ring + illuminated Meridian Bay
 * suspension bridge landmark overlooking the east bay.
 */
export function buildSkylineAndBridge(
  group: THREE.Group,
  boxGeo: THREE.BoxGeometry,
  downtownTex: { map: THREE.CanvasTexture; emissiveMap: THREE.CanvasTexture },
  beaconLights: THREE.Mesh[],
  rand: () => number,
  disposables: { dispose: () => void }[],
): SkylineHandle {
  const dummy = new THREE.Object3D();
  const skyTowerCount = 72;
  const skyTowerMat = new THREE.MeshStandardMaterial({
    color: 0x162238,
    map: downtownTex.map,
    emissive: new THREE.Color(0xffffff),
    emissiveMap: downtownTex.emissiveMap,
    emissiveIntensity: 0.42,
    roughness: 0.72,
    metalness: 0.3,
    envMapIntensity: 0.25,
  });
  const skyTowers = new THREE.InstancedMesh(boxGeo, skyTowerMat, skyTowerCount);
  for (let i = 0; i < skyTowerCount; i++) {
    const a = (i / skyTowerCount) * Math.PI * 2 + (rand() - 0.5) * 0.05;
    const dist = 1080 + rand() * 340;
    const th = 75 + rand() * 195;
    const tw = 38 + rand() * 58;
    dummy.position.set(Math.cos(a) * dist, th * 0.5 - 2, Math.sin(a) * dist);
    dummy.scale.set(tw, th, tw * 0.85);
    dummy.rotation.set(0, -a, 0);
    dummy.updateMatrix();
    skyTowers.setMatrixAt(i, dummy.matrix);
  }
  skyTowers.instanceMatrix.needsUpdate = true;
  group.add(skyTowers);

  const bridgeGroup = new THREE.Group();
  bridgeGroup.position.set(920, 0, -40);
  const bridgeSteelMat = new THREE.MeshStandardMaterial({
    color: 0x222c3c,
    roughness: 0.48,
    metalness: 0.78,
    envMapIntensity: 0.5,
  });
  const bridgeDeckLightMat = new THREE.MeshBasicMaterial({ color: 0xffd199 });
  const bridgeBeaconMat = new THREE.MeshBasicMaterial({ color: 0xff3b5c });
  const bridgeCableMat = new THREE.MeshBasicMaterial({ color: 0x9ab3d8, transparent: true, opacity: 0.55 });

  const deckGeo = new THREE.BoxGeometry(26, 4.2, 1080);
  const deckMesh = new THREE.Mesh(deckGeo, bridgeSteelMat);
  deckMesh.position.y = 32;
  bridgeGroup.add(deckMesh);

  const deckGlowGeo = new THREE.BoxGeometry(27.2, 0.8, 1076);
  const deckGlow = new THREE.Mesh(deckGlowGeo, bridgeDeckLightMat);
  deckGlow.position.y = 33.4;
  bridgeGroup.add(deckGlow);

  const pylonHeight = 138;
  const pylonZ = [-260, 260];
  const pylonLegGeo = new THREE.BoxGeometry(5.5, pylonHeight, 6.2);
  const crossBeamGeo = new THREE.BoxGeometry(30, 4.4, 5.2);
  const bridgeBeaconGeo = new THREE.SphereGeometry(2.1, 8, 8);

  for (const pz of pylonZ) {
    for (const px of [-13.5, 13.5]) {
      const leg = new THREE.Mesh(pylonLegGeo, bridgeSteelMat);
      leg.position.set(px, pylonHeight * 0.5 - 2, pz);
      bridgeGroup.add(leg);

      const beacon = new THREE.Mesh(bridgeBeaconGeo, bridgeBeaconMat);
      beacon.position.set(px, pylonHeight + 0.5, pz);
      bridgeGroup.add(beacon);
      beaconLights.push(beacon);
    }
    for (const cy of [62, 98, 130]) {
      const cb = new THREE.Mesh(crossBeamGeo, bridgeSteelMat);
      cb.position.set(0, cy, pz);
      bridgeGroup.add(cb);
    }
  }

  const hangerGeo = new THREE.BoxGeometry(0.45, 1, 0.45);
  for (const sideX of [-13.5, 13.5]) {
    const cablePts: THREE.Vector3[] = [];
    for (let z = -530; z <= 530; z += 18) {
      let y = 38;
      if (z >= -260 && z <= 260) {
        const u = z / 260;
        y = 46 + (pylonHeight - 50) * u * u;
      } else {
        const u = (Math.abs(z) - 260) / 270;
        y = 36 + (pylonHeight - 40) * Math.pow(1 - u, 1.45);
      }
      cablePts.push(new THREE.Vector3(sideX, y, z));

      if (Math.abs(z % 36) < 18 && y > 38) {
        const hLen = y - 34;
        const hanger = new THREE.Mesh(hangerGeo, bridgeCableMat);
        hanger.position.set(sideX, 34 + hLen * 0.5, z);
        hanger.scale.y = hLen;
        bridgeGroup.add(hanger);
      }
    }
    const curve = new THREE.CatmullRomCurve3(cablePts);
    const tubeGeo = new THREE.TubeGeometry(curve, 64, 0.65, 5, false);
    const tube = new THREE.Mesh(tubeGeo, bridgeSteelMat);
    bridgeGroup.add(tube);
    disposables.push(tubeGeo);
  }
  group.add(bridgeGroup);

  disposables.push(
    skyTowerMat,
    bridgeSteelMat,
    bridgeDeckLightMat,
    bridgeBeaconMat,
    bridgeCableMat,
    deckGeo,
    deckGlowGeo,
    pylonLegGeo,
    crossBeamGeo,
    bridgeBeaconGeo,
    hangerGeo,
  );

  return { skyTowerMat, bridgeSteelMat, bridgeDeckLightMat };
}
