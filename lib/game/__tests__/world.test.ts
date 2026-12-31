import test from "node:test";
import assert from "node:assert/strict";
import * as THREE from "three";
import {
  COVER_ZONES,
  getGroundHeight,
  getSurfaceAt,
  getSurfaceLayerAt,
  getTunnelFactorAt,
  isInCoverZone,
  ROAD_GRID_LINES,
} from "../../data/districts";
import { createSeededRandom, SeededRng, valueNoise1D } from "../rng";
import { SpatialHashGrid } from "../spatialHash";
import { disposeObjectTree } from "../vehicleMesh";
import { getTrafficSignalPhase } from "../world/shaders";
import { shouldStopForTrafficSignal } from "../systems/TrafficSystem";
import { computeSurfaceNormalAt } from "../systems/DecalSystem";
import {
  computeCornerSpeedLimitKmh,
  computeTurnCurvature,
  getRaceSectorIndex,
  sampleCatmullRom,
} from "../ai/racingSpline";
import {
  applyIntersectionTurn,
  decideIntersectionTurn,
  getUpcomingIntersection,
} from "../traffic/routing";
import { generatePoliceDispatchLine, hexToRadioColor } from "../police/radioScanner";
import { getAcousticZoneParams, getEngineSynthProfile } from "../audio/engineSynth";
import { nextRadioChannel, RADIO_CHANNELS } from "../audio/radioChannels";
import { VEHICLES } from "../../data/vehicles";


test('SpatialHashGrid inserts, deduplicates multi-cell items, and queries locally', () => {
  const grid = new SpatialHashGrid<{ minX: number; maxX: number; minZ: number; maxZ: number; id: string }>(32);
  const big = { minX: -40, maxX: 40, minZ: -10, maxZ: 10, id: 'big' };
  const far = { minX: 300, maxX: 320, minZ: 300, maxZ: 320, id: 'far' };
  grid.insertMany([big, far]);
  assert.equal(grid.size, 2);
  const nearOrigin = grid.query(0, 0, 50);
  assert.equal(nearOrigin.length, 1);
  assert.equal(nearOrigin[0].id, 'big');
  const nearFar = grid.query(310, 310, 20);
  assert.equal(nearFar.length, 1);
  assert.equal(nearFar[0].id, 'far');
});

test('getSurfaceAt distinguishes dry, gravel, steel-grating, airport-concrete, and rumble-strip', () => {
  assert.equal(getSurfaceAt(0, 0, 'day').type, 'dry-asphalt');
  assert.equal(getSurfaceAt(11.8, 60, 'day').type, 'rumble-strip');
  assert.equal(getSurfaceAt(60, 60, 'day').type, 'gravel');
  assert.equal(getSurfaceAt(-480, 120, 'day').type, 'steel-grating');
  assert.equal(getSurfaceAt(240, 480, 'day').type, 'airport-concrete');
});

test('disposeObjectTree disposes every unique geometry and material in a rig hierarchy', () => {
  const root = new THREE.Group();
  const sharedGeo = new THREE.BoxGeometry(1, 1, 1);
  const uniqueGeo = new THREE.SphereGeometry(0.5);
  const sharedMat = new THREE.MeshBasicMaterial({ color: 0xffffff });
  const multiMatA = new THREE.MeshBasicMaterial({ color: 0xff0000 });
  const multiMatB = new THREE.MeshBasicMaterial({ color: 0x00ff00 });

  let disposedGeos = 0;
  let disposedMats = 0;
  for (const g of [sharedGeo, uniqueGeo]) {
    const orig = g.dispose.bind(g);
    g.dispose = () => {
      disposedGeos += 1;
      orig();
    };
  }
  for (const m of [sharedMat, multiMatA, multiMatB]) {
    const orig = m.dispose.bind(m);
    m.dispose = () => {
      disposedMats += 1;
      orig();
    };
  }

  root.add(new THREE.Mesh(sharedGeo, sharedMat));
  root.add(new THREE.Mesh(sharedGeo, sharedMat));
  root.add(new THREE.Mesh(uniqueGeo, [multiMatA, multiMatB]));

  const counts = disposeObjectTree(root);
  assert.deepEqual(counts, { geometries: 2, materials: 3 });
  assert.equal(disposedGeos, 2);
  assert.equal(disposedMats, 3);
});

test('getTrafficSignalPhase cycles through 0-3 every 16s and shouldStopForTrafficSignal reacts accurately', () => {
  assert.equal(getTrafficSignalPhase(0), 0);
  assert.equal(getTrafficSignalPhase(5.9), 0);
  assert.equal(getTrafficSignalPhase(6.1), 1);
  assert.equal(getTrafficSignalPhase(8.1), 2);
  assert.equal(getTrafficSignalPhase(14.1), 3);
  assert.equal(getTrafficSignalPhase(16.2), 0);

  // At grid line 0, approaching from z = -20 moving +1 (distToStop = 20 in [11, 29])
  assert.equal(shouldStopForTrafficSignal('z', -20, 1, 2), true);
  assert.equal(shouldStopForTrafficSignal('z', -20, 1, 3), true);
  assert.equal(shouldStopForTrafficSignal('z', -20, 1, 0), false);
  // Outside approach window
  assert.equal(shouldStopForTrafficSignal('z', -60, 1, 2), false);
  // East-west car stops during NS green/amber (phases 0 and 1)
  assert.equal(shouldStopForTrafficSignal('x', -20, 1, 0), true);
  assert.equal(shouldStopForTrafficSignal('x', -20, 1, 2), false);
  // Undefined signal phase never stops
  assert.equal(shouldStopForTrafficSignal('z', -20, 1, undefined), false);
});

test('repeated disposeObjectTree cycles cleanly dispose every rig allocation', () => {
  let totalGeo = 0;
  let totalMat = 0;
  for (let i = 0; i < 5; i++) {
    const g = new THREE.Group();
    const box = new THREE.BoxGeometry(1, 1, 1);
    const mat = new THREE.MeshStandardMaterial({ color: i * 1000 });
    g.add(new THREE.Mesh(box, mat));
    const c = disposeObjectTree(g);
    totalGeo += c.geometries;
    totalMat += c.materials;
  }
  assert.equal(totalGeo, 5);
  assert.equal(totalMat, 5);
});

test('SeededRng and valueNoise1D are deterministic and bounded', () => {
  const r1 = new SeededRng(0x1234abcd);
  const r2 = new SeededRng(0x1234abcd);
  const seq1 = Array.from({ length: 8 }, () => r1.next());
  const seq2 = Array.from({ length: 8 }, () => r2.next());
  assert.deepEqual(seq1, seq2);
  assert.ok(seq1.every((v) => v >= 0 && v < 1));

  const n1 = valueNoise1D(3.45, 77);
  const n2 = valueNoise1D(3.45, 77);
  assert.equal(n1, n2);
  assert.ok(n1 >= -1 && n1 <= 1);
});

test('COVER_ZONES detects alley hiding spots and getGroundHeight keeps intersections and airport flat', () => {
  assert.ok(COVER_ZONES.length >= 4);
  const first = COVER_ZONES[0];
  assert.ok(isInCoverZone((first.minX + first.maxX) * 0.5, (first.minZ + first.maxZ) * 0.5) !== null);
  assert.equal(isInCoverZone(0, 0), null);

  for (const x of ROAD_GRID_LINES) {
    for (const z of ROAD_GRID_LINES) {
      assert.equal(getGroundHeight(x, z), 0, `expected flat intersection at (${x},${z})`);
    }
  }
  assert.equal(getGroundHeight(240, 480), 0);
  assert.ok(getGroundHeight(-360, -360) > 0.5, 'expected Crown Heights terrain rise');
  assert.ok(getGroundHeight(360, -120) >= 0, 'expected non-negative Meridian Coast elevation');
});

test("unified RNG factory is deterministic and terrain grounding covers slopes", () => {
  const a = createSeededRandom(42);
  const b = createSeededRandom(42);
  for (let i = 0; i < 10; i++) {
    assert.equal(a(), b());
  }
  assert.ok(getGroundHeight(-360, -360) > 0.5);
  assert.equal(getGroundHeight(0, 0), 0);
});

test("expanded vehicle fleet includes 15 rides, EV hyper-GT, and two bikes", () => {
  assert.ok(VEHICLES.length >= 15, `expected >= 15 vehicles, got ${VEHICLES.length}`);
  const ids = new Set(VEHICLES.map((v) => v.id));
  assert.equal(ids.size, VEHICLES.length, "vehicle ids must be unique");
  const ev = VEHICLES.find((v) => v.id === "volta-ev");
  assert.ok(ev, "expected volta-ev in fleet");
  assert.equal(ev.handling.isElectric, true);
  const bikes = VEHICLES.filter((v) => v.geometry.isBike);
  assert.ok(bikes.length >= 2, `expected >= 2 bikes, got ${bikes.length}`);
});

test("vertical layers and tunnel factors resolve overpass decks, tunnels, and pass-underneath clearance", () => {
  // Ground at origin
  assert.equal(getSurfaceLayerAt(0, 0, 0).layer, "ground");
  assert.equal(getTunnelFactorAt(0, 0), 0);

  // Underpass tunnel tube in Midtown Express Tube (x in [-90, 90], z in [-256, -224])
  const tun = getSurfaceLayerAt(0, 0, -240);
  assert.equal(tun.layer, "tunnel");
  assert.equal(tun.zoneName, "Midtown Express Tube");
  assert.equal(getTunnelFactorAt(0, -240), 1);

  // Meridian Skyway Deck (x in [466, 494], z in [-220, 20], deckY = 6.2)
  const underDeck = getSurfaceLayerAt(480, 0, -100);
  assert.equal(underDeck.layer, "ground");
  const onDeck = getSurfaceLayerAt(480, 6.0, -100);
  assert.equal(onDeck.layer, "overpass");
  assert.equal(onDeck.y, 6.2);
  assert.equal(getTunnelFactorAt(480, -100), 0.68);
});

test("computeSurfaceNormalAt returns unit up on flat intersections and tilted normal on Crown Heights ridge", () => {
  const flat = computeSurfaceNormalAt(0, 0);
  assert.ok(Math.abs(Math.hypot(flat.nx, flat.ny, flat.nz) - 1) < 1e-4);
  assert.ok(flat.ny > 0.999);

  const ridge = computeSurfaceNormalAt(-360, -360);
  assert.ok(Math.abs(Math.hypot(ridge.nx, ridge.ny, ridge.nz) - 1) < 1e-4);
  assert.ok(ridge.ny < 0.9999 && ridge.ny > 0.5);
});

test("racingSpline evaluates Catmull-Rom, curvature speed limits, and race sectors", () => {
  const p0 = { x: 0, z: 0 };
  const p1 = { x: 0, z: -20 };
  const p2 = { x: 20, z: -40 };
  const p3 = { x: 40, z: -40 };
  const start = sampleCatmullRom(p0, p1, p2, p3, 0);
  const end = sampleCatmullRom(p0, p1, p2, p3, 1);
  assert.ok(Math.abs(start.x - p1.x) < 1e-6 && Math.abs(start.z - p1.z) < 1e-6);
  assert.ok(Math.abs(end.x - p2.x) < 1e-6 && Math.abs(end.z - p2.z) < 1e-6);

  const straightCurv = computeTurnCurvature({ x: 0, z: 0 }, { x: 0, z: -20 }, { x: 0, z: -40 });
  const sharpCurv = computeTurnCurvature({ x: 0, z: 0 }, { x: 0, z: -20 }, { x: 20, z: -20 });
  assert.equal(straightCurv, 0);
  assert.ok(sharpCurv > 0.05);

  const straightSpeed = computeCornerSpeedLimitKmh(straightCurv, 260, 1.0);
  const cornerSpeed = computeCornerSpeedLimitKmh(sharpCurv, 260, 1.0);
  assert.equal(straightSpeed, 260);
  assert.ok(cornerSpeed < straightSpeed && cornerSpeed >= 58);

  assert.equal(getRaceSectorIndex(0, 9), 0);
  assert.equal(getRaceSectorIndex(4, 9), 1);
  assert.equal(getRaceSectorIndex(8, 9), 2);
});

test("traffic routing is deterministic, rotates turn vectors, and finds upcoming intersections", () => {
  const i1 = decideIntersectionTurn(3, 0, "z", 1);
  const i2 = decideIntersectionTurn(3, 0, "z", 1);
  assert.equal(i1, i2);

  assert.deepEqual(applyIntersectionTurn("z", -1, "straight"), { axis: "z", dir: -1 });
  assert.deepEqual(applyIntersectionTurn("z", -1, "right"), { axis: "x", dir: 1 });
  assert.deepEqual(applyIntersectionTurn("x", 1, "right"), { axis: "z", dir: 1 });

  const nextInt = getUpcomingIntersection(-20, 1);
  assert.ok(nextInt !== null && nextInt.coord === 0 && nextInt.dist === 20);
});

test("police radio scanner generates contextual callouts and color names", () => {
  const tunLine = generatePoliceDispatchLine({
    heatLevel: 3,
    districtName: "Iron Harbor",
    speedKmh: 165,
    inTunnel: true,
    tickSeed: 7,
  });
  assert.ok(tunLine.includes("tunnel cover") && tunLine.includes("Iron Harbor"));

  const airLine = generatePoliceDispatchLine({
    heatLevel: 5,
    districtName: "Downtown",
    speedKmh: 220,
    chopperActive: true,
    vehicleColorName: "red",
    tickSeed: 12,
  });
  assert.ok(airLine.includes("Air-1") && airLine.includes("red") && airLine.includes("220 km/h"));
  assert.equal(hexToRadioColor("#ef4444"), "red");
  assert.equal(hexToRadioColor("#0f172a"), "dark");
});

test("engine synth recipes, acoustic zones, and radio channel cycling behave accurately", () => {
  const ev = VEHICLES.find((v) => v.id === "volta-ev");
  assert.ok(ev);
  assert.equal(getEngineSynthProfile(ev).arch, "EV");
  assert.equal(getEngineSynthProfile(ev).crackleChance, 0);

  const acousticOpen = getAcousticZoneParams(0, false);
  const acousticTunnelCockpit = getAcousticZoneParams(1, true);
  assert.ok(acousticTunnelCockpit.reverbSend > acousticOpen.reverbSend);
  assert.ok(acousticTunnelCockpit.cockpitCutoffHz < acousticOpen.cockpitCutoffHz);

  assert.equal(nextRadioChannel("synthwave").id, "phonk");
  const last = RADIO_CHANNELS[RADIO_CHANNELS.length - 1];
  assert.equal(nextRadioChannel(last.id).id, RADIO_CHANNELS[0].id);
});


