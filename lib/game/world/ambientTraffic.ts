import * as THREE from 'three';

export interface AmbientTrafficHandle {
  group: THREE.Group;
  update: (elapsedSec: number) => void;
  dispose: () => void;
}

/**
 * Builds high-altitude ambient commercial aircraft with swept wings, dual
 * engine nacelles, aviation red/green/white blinking strobes, and subtle
 * fading contrail ribbons crossing the Vesper Bay skyline.
 */
export function buildAmbientAircraft(scene: THREE.Scene): AmbientTrafficHandle {
  const group = new THREE.Group();
  const disposables: { dispose: () => void }[] = [];

  const bodyMat = new THREE.MeshStandardMaterial({ color: 0xe2e8f0, roughness: 0.35, metalness: 0.45 });
  const darkMat = new THREE.MeshStandardMaterial({ color: 0x334155, roughness: 0.5, metalness: 0.65 });
  const redStrobeMat = new THREE.MeshBasicMaterial({ color: 0xf43f5e });
  const greenStrobeMat = new THREE.MeshBasicMaterial({ color: 0x34d399 });
  const whiteStrobeMat = new THREE.MeshBasicMaterial({ color: 0xf8fafc });
  const trailMat = new THREE.MeshBasicMaterial({
    color: 0xe2e8f0,
    transparent: true,
    opacity: 0.14,
    depthWrite: false,
    side: THREE.DoubleSide,
  });
  disposables.push(bodyMat, darkMat, redStrobeMat, greenStrobeMat, whiteStrobeMat, trailMat);

  const jet = new THREE.Group();
  const fuseGeo = new THREE.CylinderGeometry(0.85, 0.95, 17, 10);
  fuseGeo.rotateX(Math.PI / 2);
  const fuse = new THREE.Mesh(fuseGeo, bodyMat);
  const noseGeo = new THREE.ConeGeometry(0.85, 3.2, 10);
  noseGeo.rotateX(-Math.PI / 2);
  const nose = new THREE.Mesh(noseGeo, bodyMat);
  nose.position.z = -10.1;

  const wingGeo = new THREE.BoxGeometry(20, 0.28, 3.1);
  const wing = new THREE.Mesh(wingGeo, bodyMat);
  wing.position.set(0, -0.2, -0.5);

  const tailHGeo = new THREE.BoxGeometry(7.2, 0.22, 1.8);
  const tailH = new THREE.Mesh(tailHGeo, bodyMat);
  tailH.position.set(0, 0.35, 7.2);

  const tailVGeo = new THREE.BoxGeometry(0.28, 3.6, 2.6);
  const tailV = new THREE.Mesh(tailVGeo, darkMat);
  tailV.position.set(0, 2.0, 7.1);

  const nacelleGeo = new THREE.CylinderGeometry(0.48, 0.44, 2.8, 8);
  nacelleGeo.rotateX(Math.PI / 2);
  const engL = new THREE.Mesh(nacelleGeo, darkMat);
  engL.position.set(-4.2, -0.65, -0.9);
  const engR = new THREE.Mesh(nacelleGeo, darkMat);
  engR.position.set(4.2, -0.65, -0.9);

  const strobeGeo = new THREE.SphereGeometry(0.42, 6, 6);
  const navRed = new THREE.Mesh(strobeGeo, redStrobeMat);
  navRed.position.set(-10.0, -0.1, -0.5);
  const navGreen = new THREE.Mesh(strobeGeo, greenStrobeMat);
  navGreen.position.set(10.0, -0.1, -0.5);
  const strobeTail = new THREE.Mesh(strobeGeo, whiteStrobeMat);
  strobeTail.position.set(0, 3.9, 7.6);

  const trailGeo = new THREE.PlaneGeometry(0.9, 48);
  trailGeo.rotateX(-Math.PI / 2);
  const trailL = new THREE.Mesh(trailGeo, trailMat);
  trailL.position.set(-4.2, -0.65, 25);
  const trailR = new THREE.Mesh(trailGeo, trailMat);
  trailR.position.set(4.2, -0.65, 25);

  disposables.push(fuseGeo, noseGeo, wingGeo, tailHGeo, tailVGeo, nacelleGeo, strobeGeo, trailGeo);
  jet.add(fuse, nose, wing, tailH, tailV, engL, engR, navRed, navGreen, strobeTail, trailL, trailR);
  jet.rotation.y = -Math.PI / 2;
  group.add(jet);

  // Illuminated harbor cargo ship & ferry circling perimeter Vesper Bay with wakes
  const shipHullMat = new THREE.MeshStandardMaterial({ color: 0x1e293b, roughness: 0.65, metalness: 0.4 });
  const shipDeckMat = new THREE.MeshStandardMaterial({ color: 0x991b1b, roughness: 0.55, metalness: 0.3 });
  const cabinLitMat = new THREE.MeshBasicMaterial({ color: 0xfef3c7 });
  const wakeMat = new THREE.MeshBasicMaterial({
    color: 0xe0f2fe,
    transparent: true,
    opacity: 0.24,
    depthWrite: false,
    side: THREE.DoubleSide,
  });
  const hullGeo = new THREE.BoxGeometry(11, 5.2, 46);
  const bridgeGeo = new THREE.BoxGeometry(9.5, 8.5, 9);
  const winGeo = new THREE.BoxGeometry(9.8, 1.4, 3.2);
  const cargoGeo = new THREE.BoxGeometry(8.5, 4.0, 26);
  const wakeGeo = new THREE.PlaneGeometry(16, 48);
  wakeGeo.rotateX(-Math.PI / 2);
  disposables.push(shipHullMat, shipDeckMat, cabinLitMat, wakeMat, hullGeo, bridgeGeo, winGeo, cargoGeo, wakeGeo);

  const ship = new THREE.Group();
  const hull = new THREE.Mesh(hullGeo, shipHullMat);
  hull.position.y = 2.0;
  const bridge = new THREE.Mesh(bridgeGeo, bodyMat);
  bridge.position.set(0, 7.2, 14);
  const winBand = new THREE.Mesh(winGeo, cabinLitMat);
  winBand.position.set(0, 9.8, 14);
  const cargo = new THREE.Mesh(cargoGeo, shipDeckMat);
  cargo.position.set(0, 6.0, -5);
  const wake = new THREE.Mesh(wakeGeo, wakeMat);
  wake.position.set(0, 0.08, 44);
  ship.add(hull, bridge, winBand, cargo, wake);
  group.add(ship);

  scene.add(group);

  return {
    group,
    update: (elapsedSec: number) => {
      jet.position.set(((elapsedSec * 38 + 400) % 1600) - 800, 138 + Math.sin(elapsedSec * 0.25) * 4, 460);
      const blink = Math.sin(elapsedSec * 6.5) > 0.72;
      strobeTail.visible = blink;
      navRed.visible = Math.sin(elapsedSec * 2.2) > -0.2;
      navGreen.visible = navRed.visible;

      // Harbor cargo ship slowly cruises the outer east bay past Meridian Coast
      const shipZ = ((elapsedSec * 12 + 600) % 1800) - 900;
      ship.position.set(845, -0.15 + Math.sin(elapsedSec * 0.9) * 0.18, shipZ);
      ship.rotation.y = Math.PI;
    },
    dispose: () => {
      scene.remove(group);
      for (const d of disposables) d.dispose();
    },
  };
}
