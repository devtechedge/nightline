import * as THREE from 'three';
import { getGroundHeight, type CityBlock } from '@/lib/data/districts';
import { populateDistrictBlock, type DistrictBuildContext } from '@/lib/game/world/districts/types';

/** Vesper Downtown financial district: high-rise glass towers with LED crowns and signage fins. */
export function buildDowntownBlock(block: CityBlock, ctx: DistrictBuildContext): void {
  populateDistrictBlock(block, ctx, {
    bucket: 'downtown',
    allowStorefrontBands: true,
    allowVerticalBlades: true,
    spireThreshold: 64,
  });
}

export interface DowntownLandmarksHandle {
  update: (elapsed: number) => void;
}

/**
 * Adds Downtown signature landmarks: elevated glass skybridges across avenues,
 * central reflecting plaza obelisk, glowing ticker ribbons, and rooftop helipads
 * with blinking aviation strobes.
 */
export function buildDowntownLandmarks(
  group: THREE.Group,
  disposables: { dispose: () => void }[],
): DowntownLandmarksHandle {
  const landmarkGroup = new THREE.Group();
  const steelMat = new THREE.MeshStandardMaterial({ color: 0x1e293b, roughness: 0.32, metalness: 0.85 });
  const glassMat = new THREE.MeshStandardMaterial({
    color: 0x38bdf8,
    emissive: 0x0284c7,
    emissiveIntensity: 0.55,
    roughness: 0.12,
    metalness: 0.8,
    transparent: true,
    opacity: 0.72,
  });
  const tickerMat = new THREE.MeshBasicMaterial({ color: 0x22d3ee });
  const strobeMat = new THREE.MeshBasicMaterial({ color: 0xf43f5e });
  const plazaWaterMat = new THREE.MeshStandardMaterial({ color: 0x0ea5e9, roughness: 0.08, metalness: 0.9 });
  const padMat = new THREE.MeshStandardMaterial({ color: 0x334155, roughness: 0.7, metalness: 0.2 });

  // 1. Elevated glass skybridges spanning Downtown avenues (12m clearance above cars)
  const bridgeSpecs: [number, number, number][] = [
    [0, -295, 0],
    [0, -185, 0],
    [-240, -240, Math.PI / 2],
  ];
  const deckGeo = new THREE.BoxGeometry(34, 0.9, 6.2);
  const tubeGeo = new THREE.BoxGeometry(32, 3.6, 5.2);
  const railGeo = new THREE.BoxGeometry(34.4, 0.28, 6.5);
  const pierGeo = new THREE.BoxGeometry(2.2, 13.5, 2.2);

  for (const [bx, bz, rot] of bridgeSpecs) {
    const bg = new THREE.Group();
    const deck = new THREE.Mesh(deckGeo, steelMat);
    deck.position.y = 12.2;
    const tube = new THREE.Mesh(tubeGeo, glassMat);
    tube.position.y = 14.3;
    const rail = new THREE.Mesh(railGeo, tickerMat);
    rail.position.y = 12.6;
    for (const sx of [-14.5, 14.5]) {
      const pier = new THREE.Mesh(pierGeo, steelMat);
      pier.position.set(sx, 6.75, 0);
      bg.add(pier);
    }
    bg.add(deck, tube, rail);
    bg.position.set(bx, getGroundHeight(bx, bz), bz);
    bg.rotation.y = rot;
    landmarkGroup.add(bg);
  }

  // 2. Central reflecting plaza monument off the downtown boulevard
  const plazaGroup = new THREE.Group();
  plazaGroup.position.set(-54, getGroundHeight(-54, -296), -296);
  const poolGeo = new THREE.CylinderGeometry(12, 12.8, 0.6, 24);
  const pool = new THREE.Mesh(poolGeo, plazaWaterMat);
  pool.position.y = 0.25;
  const plinthGeo = new THREE.CylinderGeometry(2.6, 3.6, 1.4, 8);
  const plinth = new THREE.Mesh(plinthGeo, steelMat);
  plinth.position.y = 0.9;
  const obeliskGeo = new THREE.ConeGeometry(1.7, 16, 4);
  const obelisk = new THREE.Mesh(obeliskGeo, glassMat);
  obelisk.position.y = 9.6;
  const ringGeo = new THREE.TorusGeometry(4.2, 0.16, 8, 32);
  const haloRing = new THREE.Mesh(ringGeo, tickerMat);
  haloRing.position.y = 6.2;
  haloRing.rotation.x = Math.PI / 2;
  plazaGroup.add(pool, plinth, obelisk, haloRing);
  landmarkGroup.add(plazaGroup);

  // 3. Rooftop helipads with blinking aviation strobes
  const padGeo = new THREE.CylinderGeometry(7.5, 7.5, 0.6, 20);
  const strobeGeo = new THREE.SphereGeometry(0.62, 8, 8);
  const helipadCoords: [number, number, number][] = [
    [-76, 68, -195],
    [78, 76, -285],
    [82, 58, -185],
  ];
  const strobes: THREE.Mesh[] = [];
  for (const [hx, hy, hz] of helipadCoords) {
    const pad = new THREE.Mesh(padGeo, padMat);
    pad.position.set(hx, hy, hz);
    const s = new THREE.Mesh(strobeGeo, strobeMat);
    s.position.set(hx, hy + 0.95, hz);
    strobes.push(s);
    landmarkGroup.add(pad, s);
  }

  group.add(landmarkGroup);
  disposables.push(
    steelMat,
    glassMat,
    tickerMat,
    strobeMat,
    plazaWaterMat,
    padMat,
    deckGeo,
    tubeGeo,
    railGeo,
    pierGeo,
    poolGeo,
    plinthGeo,
    obeliskGeo,
    ringGeo,
    padGeo,
    strobeGeo,
  );

  return {
    update: (elapsed: number) => {
      const pulse = 0.65 + Math.sin(elapsed * 2.8) * 0.35;
      tickerMat.color.setRGB(0.13 * pulse, 0.83 * pulse, 0.93 * pulse);
      haloRing.rotation.z = elapsed * 0.45;
      const strobeOn = Math.sin(elapsed * 5.2) > 0.3;
      for (const s of strobes) s.visible = strobeOn;
    },
  };
}
