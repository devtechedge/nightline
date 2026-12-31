import * as THREE from 'three';
import { getGroundHeight, ROAD_GRID_LINES, ROAD_WIDTH } from '@/lib/data/districts';
import { RACE_EVENTS } from '@/lib/data/events';
import { createBarkTexture, createBillboardTexture, createLeafClusterTexture } from '@/lib/game/textures';

export interface SharedPropsHandles {
  animatedBillboards: THREE.Mesh[];
  eventMarkers: Map<string, THREE.Group>;
  sigGreenMat: THREE.MeshBasicMaterial;
  sigRedMat: THREE.MeshBasicMaterial;
  canopyMat: THREE.MeshStandardMaterial;
  trunkMat: THREE.MeshStandardMaterial;
}

/**
 * Builds shared city infrastructure: highway LED billboards, organic branching
 * boulevard trees, airport runway edge lights, discoverable event rings, and
 * intersection traffic signal gantries.
 */
export function buildSharedProps(
  group: THREE.Group,
  disposables: { dispose: () => void }[],
  rand: () => number,
): SharedPropsHandles {
  const dummy = new THREE.Object3D();
  const tmpColor = new THREE.Color();
  const animatedBillboards: THREE.Mesh[] = [];
  const eventMarkers = new Map<string, THREE.Group>();

  // Highway Gantries & LED Billboards
  const billboardDefs = [
    { x: 0, y: 15, z: -140, rotY: 0, w: 32, h: 10.6, t: 'VESPER CITY', s: 'NIGHTLINE UNDERGROUND', c: '#22d3ee' },
    { x: 0, y: 16, z: -360, rotY: 0, w: 34, h: 11.2, t: 'DOWNTOWN LOOP', s: 'SPRINT & CIRCUIT SERIES', c: '#f59e0b' },
    { x: 0, y: 14, z: 130, rotY: Math.PI, w: 32, h: 10.4, t: 'NEON QUARTER', s: 'DRIFT DIVISION LIVE', c: '#e879f9' },
    { x: -340, y: 14, z: 0, rotY: -Math.PI / 2, w: 30, h: 10, t: 'IRON HARBOR', s: 'RESTRICTED LOCKUP ZONE', c: '#f59e0b' },
    { x: 480, y: 15, z: -120, rotY: 0, w: 30, h: 10, t: 'MERIDIAN COAST', s: 'HIGH-SPEED TRAP AHEAD', c: '#38bdf8' },
    { x: 240, y: 14, z: 480, rotY: Math.PI / 2, w: 28, h: 9.5, t: 'AIRPORT STRIP', s: 'QUARTER MILE DRAG', c: '#34d399' },
  ];
  const gantryMat = new THREE.MeshStandardMaterial({ color: 0x1e293b, roughness: 0.42, metalness: 0.85 });
  disposables.push(gantryMat);

  for (const bb of billboardDefs) {
    const tex = createBillboardTexture(bb.t, bb.s, bb.c);
    disposables.push(tex);
    const gy = getGroundHeight(bb.x, bb.z);
    const boardGroup = new THREE.Group();
    boardGroup.position.set(bb.x, gy + bb.y, bb.z);
    boardGroup.rotation.y = bb.rotY;

    const frame = new THREE.Mesh(new THREE.BoxGeometry(bb.w + 0.9, bb.h + 0.9, 0.65), gantryMat);
    boardGroup.add(frame);

    const panelMat = new THREE.MeshBasicMaterial({ map: tex });
    const frontPanel = new THREE.Mesh(new THREE.PlaneGeometry(bb.w, bb.h), panelMat);
    frontPanel.position.z = 0.36;
    boardGroup.add(frontPanel);

    const backPanel = new THREE.Mesh(new THREE.PlaneGeometry(bb.w, bb.h), panelMat);
    backPanel.rotation.y = Math.PI;
    backPanel.position.z = -0.36;
    boardGroup.add(backPanel);

    group.add(boardGroup);
    animatedBillboards.push(frontPanel);

    const isEW = Math.abs(Math.sin(bb.rotY)) > 0.5;
    for (const s of [-1, 1]) {
      const px = isEW ? bb.x : bb.x + s * (bb.w * 0.48);
      const pz = isEW ? bb.z + s * (bb.w * 0.48) : bb.z;
      const legGy = getGroundHeight(px, pz);
      const topY = gy + bb.y + bb.h * 0.5;
      const legH = Math.max(4, topY - legGy + 0.8);
      const leg = new THREE.Mesh(new THREE.BoxGeometry(0.95, legH, 0.95), gantryMat);
      leg.position.set(px, legGy + legH * 0.5 - 0.8, pz);
      group.add(leg);
    }
  }

  // Branching Boulevard Trees
  const barkTex = createBarkTexture();
  const leafTex = createLeafClusterTexture();
  const trunkGeo = new THREE.CylinderGeometry(0.16, 0.3, 5.4, 8);
  const branchGeo = new THREE.CylinderGeometry(0.06, 0.14, 2.5, 6);
  const trunkMat = new THREE.MeshStandardMaterial({ color: 0xffffff, map: barkTex, roughness: 0.94, metalness: 0.02 });
  const leafCardGeo = new THREE.PlaneGeometry(4.6, 4.1);
  const canopyMat = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    map: leafTex,
    alphaTest: 0.4,
    side: THREE.DoubleSide,
    roughness: 0.85,
    metalness: 0.0,
  });
  const soilPitGeo = new THREE.BoxGeometry(2.4, 0.08, 2.4);
  const soilPitMat = new THREE.MeshStandardMaterial({ color: 0x3b2f24, roughness: 0.96, metalness: 0.0 });
  disposables.push(barkTex, leafTex, trunkGeo, branchGeo, trunkMat, leafCardGeo, canopyMat, soilPitGeo, soilPitMat);

  const treeCoords: [number, number][] = [];
  for (let z = -620; z <= 620; z += 56) {
    if (ROAD_GRID_LINES.some((cross) => Math.abs(z - cross) < 25)) continue;
    treeCoords.push([502, z], [545, z + 20]);
    if (Math.abs(z) < 420 && Math.abs(z % 112) < 56) {
      treeCoords.push([-14.5, z]);
      if (!ROAD_GRID_LINES.some((cross) => Math.abs(z + 28 - cross) < 24)) {
        treeCoords.push([14.5, z + 28]);
      }
    }
  }
  const cardsPerTree = 14;
  const trunks = new THREE.InstancedMesh(trunkGeo, trunkMat, treeCoords.length);
  const branches = new THREE.InstancedMesh(branchGeo, trunkMat, treeCoords.length * 3);
  const soilPits = new THREE.InstancedMesh(soilPitGeo, soilPitMat, treeCoords.length);
  const canopies = new THREE.InstancedMesh(leafCardGeo, canopyMat, treeCoords.length * cardsPerTree);
  const foliageShades = [0x8cc278, 0x76b065, 0x9cd184, 0x629957];
  for (let i = 0; i < treeCoords.length; i++) {
    const [tx, tz] = treeCoords[i];
    const gy = getGroundHeight(tx, tz);
    const scale = 0.88 + rand() * 0.4;
    dummy.position.set(tx, gy + 0.25, tz);
    dummy.scale.set(1, 1, 1);
    dummy.rotation.set(0, 0, 0);
    dummy.updateMatrix();
    soilPits.setMatrixAt(i, dummy.matrix);

    dummy.position.set(tx, gy + 2.7 * scale, tz);
    dummy.scale.set(scale, scale, scale);
    dummy.rotation.set((rand() - 0.5) * 0.06, rand() * Math.PI * 2, (rand() - 0.5) * 0.06);
    dummy.updateMatrix();
    trunks.setMatrixAt(i, dummy.matrix);

    for (let b = 0; b < 3; b++) {
      const ba = (b / 3) * Math.PI * 2 + rand() * 0.5;
      dummy.position.set(tx + Math.cos(ba) * 0.72 * scale, gy + 5.2 * scale, tz + Math.sin(ba) * 0.72 * scale);
      dummy.rotation.set(Math.sin(ba) * 0.58, 0, -Math.cos(ba) * 0.58);
      dummy.scale.set(scale, scale, scale);
      dummy.updateMatrix();
      branches.setMatrixAt(i * 3 + b, dummy.matrix);
    }

    for (let c = 0; c < cardsPerTree; c++) {
      const ang = (c / cardsPerTree) * Math.PI * 2 + rand() * 0.5;
      const isCrown = c < 3;
      const rad = isCrown ? 0.45 * rand() : 1.3 + rand() * 1.15;
      const cy = isCrown ? 7.8 + rand() * 0.8 : 5.4 + rand() * 2.1;
      dummy.position.set(tx + Math.cos(ang) * rad * scale, gy + cy * scale, tz + Math.sin(ang) * rad * scale);
      const cs = scale * (0.86 + rand() * 0.36);
      dummy.scale.set(cs, cs, cs);
      dummy.rotation.set(
        isCrown ? Math.PI * 0.38 + (rand() - 0.5) * 0.35 : (rand() - 0.5) * 0.95,
        rand() * Math.PI * 2,
        (rand() - 0.5) * 0.75,
      );
      dummy.updateMatrix();
      canopies.setMatrixAt(i * cardsPerTree + c, dummy.matrix);
      tmpColor.setHex(foliageShades[(i + c) % foliageShades.length]);
      canopies.setColorAt(i * cardsPerTree + c, tmpColor);
    }
  }
  for (const im of [soilPits, trunks, branches, canopies]) {
    im.instanceMatrix.needsUpdate = true;
    if (im.instanceColor) im.instanceColor.needsUpdate = true;
    group.add(im);
  }

  // Airport Runway Lights
  const rLightGeo = new THREE.SphereGeometry(0.4, 8, 8);
  const rLightMat = new THREE.MeshBasicMaterial({ color: 0x34d399 });
  disposables.push(rLightGeo, rLightMat);
  const rLights = new THREE.InstancedMesh(rLightGeo, rLightMat, 30);
  for (let i = 0; i < 15; i++) {
    const rx = 20 + i * 32;
    dummy.position.set(rx, 0.42, 480 - ROAD_WIDTH * 0.52);
    dummy.scale.set(1, 1, 1);
    dummy.updateMatrix();
    rLights.setMatrixAt(i * 2, dummy.matrix);
    dummy.position.set(rx, 0.42, 480 + ROAD_WIDTH * 0.52);
    dummy.updateMatrix();
    rLights.setMatrixAt(i * 2 + 1, dummy.matrix);
  }
  rLights.instanceMatrix.needsUpdate = true;
  group.add(rLights);

  // Discoverable Event Trigger Rings
  const markerColors: Record<string, string> = {
    circuit: '#22d3ee',
    sprint: '#38bdf8',
    'time-trial': '#f8fafc',
    drift: '#e879f9',
    drag: '#34d399',
    'highway-speed': '#f59e0b',
    interception: '#f43f5e',
    stunt: '#fb7185',
    rival: '#f59e0b',
    extraction: '#f43f5e',
  };
  for (const ev of RACE_EVENTS) {
    const mg = new THREE.Group();
    const colHex = markerColors[ev.type] ?? '#22d3ee';
    const ring = new THREE.Mesh(
      new THREE.TorusGeometry(6.0, 0.16, 8, 40),
      new THREE.MeshBasicMaterial({ color: new THREE.Color(colHex), transparent: true, opacity: 0.72 }),
    );
    ring.rotation.x = Math.PI / 2;
    ring.position.y = 0.14;
    mg.add(ring);

    const beam = new THREE.Mesh(
      new THREE.CylinderGeometry(0.08, 0.55, 11, 16, 1, true),
      new THREE.MeshBasicMaterial({
        color: new THREE.Color(colHex),
        transparent: true,
        opacity: 0.045,
        side: THREE.DoubleSide,
        depthWrite: false,
      }),
    );
    beam.position.y = 5.5;
    mg.add(beam);

    mg.position.set(ev.startPos.x, getGroundHeight(ev.startPos.x, ev.startPos.z), ev.startPos.z);
    group.add(mg);
    eventMarkers.set(ev.id, mg);
  }

  // Intersection Traffic Signal Gantries
  const sigPoleMat = new THREE.MeshStandardMaterial({ color: 0x1e2530, roughness: 0.5, metalness: 0.8 });
  const sigGreenMat = new THREE.MeshBasicMaterial({ color: 0x34d399 });
  const sigRedMat = new THREE.MeshBasicMaterial({ color: 0xf43f5e });
  const sigPositions: [number, number, boolean][] = [];
  for (const ix of ROAD_GRID_LINES) {
    for (const iz of ROAD_GRID_LINES) {
      if (Math.abs(ix) === 480 && Math.abs(iz) === 480) continue;
      sigPositions.push([ix + ROAD_WIDTH * 0.58, iz - ROAD_WIDTH * 0.58, (ix + iz) % 480 === 0]);
    }
  }
  const sigPoleGeo = new THREE.CylinderGeometry(0.14, 0.2, 6.8, 6);
  const sigArmGeo = new THREE.BoxGeometry(5.6, 0.18, 0.18);
  const sigBoxGeo = new THREE.BoxGeometry(0.45, 1.05, 0.35);
  const sigLampGeo = new THREE.SphereGeometry(0.16, 6, 6);
  disposables.push(sigPoleMat, sigGreenMat, sigRedMat, sigPoleGeo, sigArmGeo, sigBoxGeo, sigLampGeo);

  const sigPoles = new THREE.InstancedMesh(sigPoleGeo, sigPoleMat, sigPositions.length);
  const sigArms = new THREE.InstancedMesh(sigArmGeo, sigPoleMat, sigPositions.length);
  const sigBoxes = new THREE.InstancedMesh(sigBoxGeo, sigPoleMat, sigPositions.length);
  const sigLampsG = new THREE.InstancedMesh(sigLampGeo, sigGreenMat, sigPositions.length);
  const sigLampsR = new THREE.InstancedMesh(sigLampGeo, sigRedMat, sigPositions.length);
  for (let i = 0; i < sigPositions.length; i++) {
    const [sx, sz, green] = sigPositions[i];
    const gy = getGroundHeight(sx, sz);
    dummy.rotation.set(0, 0, 0);
    dummy.scale.set(1, 1, 1);
    dummy.position.set(sx, gy + 3.4, sz);
    dummy.updateMatrix();
    sigPoles.setMatrixAt(i, dummy.matrix);
    dummy.position.set(sx - 2.6, gy + 6.5, sz);
    dummy.updateMatrix();
    sigArms.setMatrixAt(i, dummy.matrix);
    dummy.position.set(sx - 4.4, gy + 6.1, sz);
    dummy.updateMatrix();
    sigBoxes.setMatrixAt(i, dummy.matrix);
    dummy.position.set(sx - 4.4, gy + (green ? 5.82 : 6.38), sz + 0.18);
    dummy.updateMatrix();
    if (green) {
      sigLampsG.setMatrixAt(i, dummy.matrix);
      dummy.position.set(0, -999, 0);
      dummy.updateMatrix();
      sigLampsR.setMatrixAt(i, dummy.matrix);
    } else {
      sigLampsR.setMatrixAt(i, dummy.matrix);
      dummy.position.set(0, -999, 0);
      dummy.updateMatrix();
      sigLampsG.setMatrixAt(i, dummy.matrix);
    }
  }
  for (const im of [sigPoles, sigArms, sigBoxes, sigLampsG, sigLampsR]) {
    im.instanceMatrix.needsUpdate = true;
    group.add(im);
  }

  return { animatedBillboards, eventMarkers, sigGreenMat, sigRedMat, canopyMat, trunkMat };
}
