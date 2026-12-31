import * as THREE from 'three';
import { getCityBlocks, getGroundHeight } from '@/lib/data/districts';
import {
  createBuildingFacadeTextures,
  createDayFacadeTextures,
  createDayStorefrontTexture,
  createSidewalkTexture,
  createStorefrontTexture,
} from '@/lib/game/textures';
import type { ColliderAABB } from '@/lib/game/physics';
import type { WeatherMode } from '@/lib/game/types';
import {
  attachParallaxWindowShader,
  buildSkyDome,
  createSeededRandom,
  getTrafficSignalPhase,
  type SignalPhase,
} from '@/lib/game/world/shaders';
import { buildVerticalStructures } from '@/lib/game/world/structures';
import { buildRoadNetwork } from '@/lib/game/world/roads';
import { buildHarborContainers } from '@/lib/game/world/harbor';
import { buildSharedProps } from '@/lib/game/world/sharedProps';
import { buildStreetFurniture } from '@/lib/game/world/streetFurniture';
import { buildSkylineAndBridge } from '@/lib/game/world/skylineAndBridge';
import { buildPedestrians } from '@/lib/game/world/pedestrians';
import { buildDowntownBlock, buildDowntownLandmarks } from '@/lib/game/world/districts/downtown';
import { buildNeonQuarterBlock, buildNeonSteamVents } from '@/lib/game/world/districts/neonQuarter';
import { buildMeridianCoastBlock, buildMeridianCoastLandmarks } from '@/lib/game/world/districts/meridianCoast';
import { buildCrownHeightsBlock, buildCrownHeightsLandmarks } from '@/lib/game/world/districts/crownHeights';
import { buildAirportBlock, buildAirportControlTower } from '@/lib/game/world/districts/airport';
import type { DistrictBuildContext, InstXform, TowerShape } from '@/lib/game/world/districts/types';

export interface CityBuildResult {
  group: THREE.Group;
  colliders: ColliderAABB[];
  eventMarkers: Map<string, THREE.Group>;
  animatedBillboards: THREE.Mesh[];
  waterMesh: THREE.Mesh;
  skyMesh: THREE.Mesh;
  beaconLights: THREE.Mesh[];
  skyUniforms: import('@/lib/game/world/shaders').SkyDomeUniforms;
  applyTimeOfDay: (weather: WeatherMode) => void;
  updatePedestrians: (
    dt: number,
    elapsed: number,
    camX?: number,
    camZ?: number,
    isRaining?: boolean,
    playerSpeedKmh?: number,
  ) => void;
  updateTrafficSignals: (elapsed: number) => void;
  updateWorldLife?: (elapsed: number, weather: WeatherMode, lightningFlash?: number, sunsetFactor?: number, stormFactor?: number) => void;
  getSignalPhase: (elapsed: number) => SignalPhase;
  dispose: () => void;
}

export function buildVesperCity(maxAniso: number): CityBuildResult {
  const group = new THREE.Group();
  const colliders: ColliderAABB[] = [];
  const beaconLights: THREE.Mesh[] = [];
  const disposables: { dispose: () => void }[] = [];
  const rand = createSeededRandom(202607);

  // 0. Atmospheric Sky Dome
  const sky = buildSkyDome();
  group.add(sky.mesh);
  disposables.push(sky);

  // 1-2. Ground, Bay Water, Seawall & Wet Asphalt Road Network (with raindrop ripples)
  const roads = buildRoadNetwork(group, colliders, maxAniso, disposables);

  // 3. Facade & Storefront PBR Materials (both day & night maps stay bound to avoid shader stalls)
  const sidewalkTex = createSidewalkTexture();
  sidewalkTex.wrapS = THREE.RepeatWrapping;
  sidewalkTex.wrapT = THREE.RepeatWrapping;
  sidewalkTex.repeat.set(8, 8);
  const sidewalkMat = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    map: sidewalkTex,
    roughness: 0.9,
    metalness: 0.06,
    envMapIntensity: 0.25,
  });

  const facadeSets = {
    downtown: createBuildingFacadeTextures('#101622', '#38bdf8', 11),
    neon: createBuildingFacadeTextures('#141022', '#e879f9', 23),
    coast: createBuildingFacadeTextures('#0f1a28', '#7dd3fc', 37),
    harbor: createBuildingFacadeTextures('#181a20', '#f59e0b', 53),
  };
  const dayFacadeSets = {
    downtown: createDayFacadeTextures('#d5dce4', '#4a7eb0', 11),
    neon: createDayFacadeTextures('#ced4de', '#5b72a8', 23),
    coast: createDayFacadeTextures('#e6e1d6', '#3d91b5', 37),
    harbor: createDayFacadeTextures('#c7bfb3', '#52687c', 53),
  };
  const storefrontTex = createStorefrontTexture('#f59e0b', 91);
  const storefrontCyan = createStorefrontTexture('#38bdf8', 42);
  const dayStorefrontWarm = createDayStorefrontTexture('#9a3412', 17);
  const dayStorefrontCool = createDayStorefrontTexture('#0f766e', 29);

  disposables.push(
    sidewalkTex,
    sidewalkMat,
    storefrontTex.map,
    storefrontTex.emissiveMap,
    storefrontCyan.map,
    storefrontCyan.emissiveMap,
    dayStorefrontWarm,
    dayStorefrontCool,
  );
  for (const s of Object.values(facadeSets)) disposables.push(s.map, s.emissiveMap, s.roughnessMap, s.bumpMap);
  for (const s of Object.values(dayFacadeSets)) disposables.push(s.map, s.roughnessMap, s.bumpMap);

  const makeTowerMat = (set: (typeof facadeSets)['downtown'], emiInt: number) =>
    new THREE.MeshStandardMaterial({
      color: 0xdce3ed,
      map: set.map,
      emissive: 0xffffff,
      emissiveMap: set.emissiveMap,
      emissiveIntensity: emiInt,
      roughnessMap: set.roughnessMap,
      bumpMap: set.bumpMap,
      bumpScale: 0.35,
      roughness: 0.72,
      metalness: 0.58,
      envMapIntensity: 0.85,
    });

  const matMap: Record<'downtown' | 'neon' | 'coast' | 'harbor' | 'mountain', THREE.MeshStandardMaterial> = {
    downtown: makeTowerMat(facadeSets.downtown, 1.15),
    neon: makeTowerMat(facadeSets.neon, 1.25),
    coast: makeTowerMat(facadeSets.coast, 1.1),
    harbor: makeTowerMat(facadeSets.harbor, 0.9),
    mountain: new THREE.MeshStandardMaterial({ color: 0x1a2130, roughness: 0.88, metalness: 0.12 }),
  };
  for (const k of ['downtown', 'neon', 'coast', 'harbor'] as const) {
    attachParallaxWindowShader(matMap[k]);
  }
  const verticalStructs = buildVerticalStructures(group, disposables);

  const retailMatWarm = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    map: storefrontTex.map,
    emissive: 0xffffff,
    emissiveMap: storefrontTex.emissiveMap,
    emissiveIntensity: 1.05,
    roughness: 0.32,
    metalness: 0.45,
  });
  const retailMatCool = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    map: storefrontCyan.map,
    emissive: 0xffffff,
    emissiveMap: storefrontCyan.emissiveMap,
    emissiveIntensity: 1.0,
    roughness: 0.32,
    metalness: 0.45,
  });
  const awningMat = new THREE.MeshStandardMaterial({ color: 0x1f2937, roughness: 0.2, metalness: 0.85, envMapIntensity: 0.9 });
  const finMat = new THREE.MeshStandardMaterial({ color: 0x263142, roughness: 0.42, metalness: 0.72 });
  const corniceMat = new THREE.MeshStandardMaterial({ color: 0x2d3748, roughness: 0.65, metalness: 0.35 });
  const roofHvacMat = new THREE.MeshStandardMaterial({ color: 0x1e2633, roughness: 0.72, metalness: 0.4 });
  const storefrontMat = new THREE.MeshBasicMaterial({ color: 0xffffff });
  const beaconMat = new THREE.MeshBasicMaterial({ color: 0xf43f5e });
  const spireMat = new THREE.MeshStandardMaterial({ color: 0x64748b, roughness: 0.3, metalness: 0.88 });
  const curbMat = new THREE.MeshStandardMaterial({ color: 0x333c4a, roughness: 0.78, metalness: 0.1 });

  const boxGeo = new THREE.BoxGeometry(1, 1, 1);
  const octGeo = new THREE.CylinderGeometry(0.45, 0.52, 1, 8);
  const cylGeo = new THREE.CylinderGeometry(0.48, 0.5, 1, 16);
  const taperGeo = new THREE.CylinderGeometry(0.36, 0.54, 1, 4);
  taperGeo.rotateY(Math.PI / 4);
  const octCorniceGeo = new THREE.CylinderGeometry(0.5, 0.5, 1, 8);
  const cylCorniceGeo = new THREE.CylinderGeometry(0.5, 0.5, 1, 16);
  const waterTankGeo = new THREE.CylinderGeometry(0.5, 0.5, 1, 10);
  const spireGeo = new THREE.CylinderGeometry(0.12, 0.36, 1, 6);
  const beaconGeo = new THREE.SphereGeometry(0.62, 8, 8);

  disposables.push(
    ...Object.values(matMap),
    retailMatWarm,
    retailMatCool,
    awningMat,
    finMat,
    corniceMat,
    roofHvacMat,
    storefrontMat,
    beaconMat,
    spireMat,
    curbMat,
    boxGeo,
    octGeo,
    cylGeo,
    taperGeo,
    octCorniceGeo,
    cylCorniceGeo,
    waterTankGeo,
    spireGeo,
    beaconGeo,
  );

  // 4. Populate all 5 district block builders via shared context
  const ctx: DistrictBuildContext = {
    rand,
    colliders,
    shapeBuckets: {
      downtown: { box: [], oct: [], cyl: [], taper: [] },
      neon: { box: [], oct: [], cyl: [], taper: [] },
      coast: { box: [], oct: [], cyl: [], taper: [] },
      harbor: { box: [], oct: [], cyl: [], taper: [] },
      mountain: { box: [], oct: [], cyl: [], taper: [] },
    },
    podiumsWarm: [],
    podiumsCool: [],
    podiumsCyl: [],
    awnings: [],
    cornerFins: [],
    cornicesBox: [],
    cornicesOct: [],
    cornicesCyl: [],
    storefrontBands: [],
    crownStripsBox: [],
    crownRingsCyl: [],
    hvacUnits: [],
    waterTanks: [],
    verticalBlades: [],
    spireCoords: [],
    sidewalkBlocks: [],
  };

  for (const block of getCityBlocks()) {
    const id = block.district.id;
    if (id === 'downtown') buildDowntownBlock(block, ctx);
    else if (id === 'neon-quarter') buildNeonQuarterBlock(block, ctx);
    else if (id === 'meridian-coast') buildMeridianCoastBlock(block, ctx);
    else if (id === 'airport') buildAirportBlock(block, ctx);
    else if (id === 'harbor') buildAirportBlock(block, ctx); // industrial box hangars
    else buildCrownHeightsBlock(block, ctx);
  }

  // Batch sidewalk pads, curbs, towers, podiums, trims & neon crowns
  const dummy = new THREE.Object3D();
  const tmpColor = new THREE.Color();
  const addInstBatch = (geo: THREE.BufferGeometry, mat: THREE.Material, list: InstXform[], receiveShadow = false) => {
    if (list.length === 0) return;
    const im = new THREE.InstancedMesh(geo, mat, list.length);
    im.receiveShadow = receiveShadow;
    for (let i = 0; i < list.length; i++) {
      dummy.position.copy(list[i].pos);
      dummy.scale.copy(list[i].scale);
      dummy.rotation.set(0, list[i].rotY ?? 0, 0);
      dummy.updateMatrix();
      im.setMatrixAt(i, dummy.matrix);
    }
    im.instanceMatrix.needsUpdate = true;
    im.computeBoundingSphere();
    group.add(im);
  };

  const swMesh = new THREE.InstancedMesh(boxGeo, sidewalkMat, ctx.sidewalkBlocks.length);
  const curbMesh = new THREE.InstancedMesh(boxGeo, curbMat, ctx.sidewalkBlocks.length);
  swMesh.receiveShadow = true;
  for (let i = 0; i < ctx.sidewalkBlocks.length; i++) {
    const sb = ctx.sidewalkBlocks[i];
    const gy = getGroundHeight(sb.x, sb.z);
    const swSkirt = gy > 0.1 ? 1.4 : 0;
    dummy.position.set(sb.x, gy + 0.12 - swSkirt * 0.5, sb.z);
    dummy.scale.set(sb.w, 0.28 + swSkirt, sb.d);
    dummy.rotation.set(0, 0, 0);
    dummy.updateMatrix();
    swMesh.setMatrixAt(i, dummy.matrix);
    dummy.position.set(sb.x, gy + 0.08 - swSkirt * 0.5, sb.z);
    dummy.scale.set(sb.w + 0.7, 0.2 + swSkirt, sb.d + 0.7);
    dummy.updateMatrix();
    curbMesh.setMatrixAt(i, dummy.matrix);
  }
  swMesh.instanceMatrix.needsUpdate = true;
  curbMesh.instanceMatrix.needsUpdate = true;
  swMesh.computeBoundingSphere();
  curbMesh.computeBoundingSphere();
  group.add(swMesh, curbMesh);

  const geoByShape: Record<TowerShape, THREE.BufferGeometry> = { box: boxGeo, oct: octGeo, cyl: cylGeo, taper: taperGeo };
  for (const [key, shapes] of Object.entries(ctx.shapeBuckets) as [keyof typeof matMap, Record<TowerShape, InstXform[]>][]) {
    for (const shapeName of ['box', 'oct', 'cyl', 'taper'] as const) {
      addInstBatch(geoByShape[shapeName], matMap[key], shapes[shapeName], true);
    }
  }
  addInstBatch(boxGeo, retailMatWarm, ctx.podiumsWarm);
  addInstBatch(boxGeo, retailMatCool, ctx.podiumsCool);
  addInstBatch(cylGeo, retailMatWarm, ctx.podiumsCyl);
  addInstBatch(boxGeo, awningMat, ctx.awnings);
  addInstBatch(boxGeo, finMat, ctx.cornerFins);
  addInstBatch(boxGeo, corniceMat, ctx.cornicesBox);
  addInstBatch(octCorniceGeo, corniceMat, ctx.cornicesOct);
  addInstBatch(cylCorniceGeo, corniceMat, ctx.cornicesCyl);
  addInstBatch(boxGeo, roofHvacMat, ctx.hvacUnits);
  addInstBatch(waterTankGeo, roofHvacMat, ctx.waterTanks);

  const nightOnlyMeshes: THREE.Object3D[] = [];
  const buildNeonInst = (
    list: { x: number; y: number; z: number; sx: number; sy: number; sz: number; color: string }[],
    mult = 0.85,
  ) => {
    if (list.length === 0) return;
    const im = new THREE.InstancedMesh(boxGeo, storefrontMat, list.length);
    for (let i = 0; i < list.length; i++) {
      const it = list[i];
      dummy.position.set(it.x, it.y, it.z);
      dummy.scale.set(it.sx, it.sy, it.sz);
      dummy.rotation.set(0, 0, 0);
      dummy.updateMatrix();
      im.setMatrixAt(i, dummy.matrix);
      tmpColor.set(it.color).multiplyScalar(mult);
      im.setColorAt(i, tmpColor);
    }
    im.instanceMatrix.needsUpdate = true;
    if (im.instanceColor) im.instanceColor.needsUpdate = true;
    im.computeBoundingSphere();
    group.add(im);
    nightOnlyMeshes.push(im);
  };
  buildNeonInst(ctx.storefrontBands.map((s) => ({ ...s, sy: 0.28 })), 0.82);
  buildNeonInst(ctx.crownStripsBox.map((s) => ({ ...s, sy: 0.34 })), 0.88);
  buildNeonInst(ctx.verticalBlades.map((s) => ({ x: s.x, y: s.y, z: s.z, sx: 0.42, sy: s.h, sz: 1.45, color: s.color })), 0.92);

  if (ctx.crownRingsCyl.length > 0) {
    const ringGeo = new THREE.TorusGeometry(0.49, 0.015, 6, 20);
    disposables.push(ringGeo);
    const ringIm = new THREE.InstancedMesh(ringGeo, storefrontMat, ctx.crownRingsCyl.length);
    for (let i = 0; i < ctx.crownRingsCyl.length; i++) {
      const r = ctx.crownRingsCyl[i];
      dummy.position.set(r.x, r.y, r.z);
      dummy.rotation.set(Math.PI / 2, 0, 0);
      dummy.scale.set(r.diam, r.diam, r.diam);
      dummy.updateMatrix();
      ringIm.setMatrixAt(i, dummy.matrix);
      tmpColor.set(r.color).multiplyScalar(0.85);
      ringIm.setColorAt(i, tmpColor);
    }
    ringIm.instanceMatrix.needsUpdate = true;
    if (ringIm.instanceColor) ringIm.instanceColor.needsUpdate = true;
    ringIm.computeBoundingSphere();
    group.add(ringIm);
    nightOnlyMeshes.push(ringIm);
  }

  for (const sp of ctx.spireCoords) {
    const mast = new THREE.Mesh(spireGeo, spireMat);
    mast.scale.set(1, sp.h, 1);
    mast.position.set(sp.x, sp.y + sp.h * 0.5, sp.z);
    group.add(mast);
    const bLight = new THREE.Mesh(beaconGeo, beaconMat);
    bLight.position.set(sp.x, sp.y + sp.h, sp.z);
    group.add(bLight);
    beaconLights.push(bLight);
  }

  // 5-10. Delegated World Modules & Landmarks
  const street = buildStreetFurniture(group, colliders, awningMat, disposables);
  const harbor = buildHarborContainers(group, colliders, disposables);
  const neonSteam = buildNeonSteamVents(group, disposables);
  const airportTower = buildAirportControlTower(group, disposables);
  const downtownLandmarks = buildDowntownLandmarks(group, disposables);
  const coastLandmarks = buildMeridianCoastLandmarks(group, disposables);
  buildCrownHeightsLandmarks(group, disposables);
  const { animatedBillboards, eventMarkers, sigGreenMat, sigRedMat, canopyMat, trunkMat } = buildSharedProps(
    group,
    disposables,
    rand,
  );
  const skyline = buildSkylineAndBridge(group, boxGeo, facadeSets.downtown, beaconLights, rand, disposables);
  const updatePedestrians = buildPedestrians(group, rand, disposables);

  let lastSigPhase = -1;
  const updateTrafficSignals = (elapsed: number) => {
    const phase = getTrafficSignalPhase(elapsed);
    if (phase === lastSigPhase) return;
    lastSigPhase = phase;
    if (phase === 0) {
      sigGreenMat.color.setHex(0x34d399);
      sigRedMat.color.setHex(0xf43f5e);
    } else if (phase === 1) {
      sigGreenMat.color.setHex(0xfbbf24);
      sigRedMat.color.setHex(0xf43f5e);
    } else if (phase === 2) {
      sigGreenMat.color.setHex(0xf43f5e);
      sigRedMat.color.setHex(0x34d399);
    } else {
      sigGreenMat.color.setHex(0xf43f5e);
      sigRedMat.color.setHex(0xfbbf24);
    }
  };

  const swapTowerMaps = (toDay: boolean) => {
    for (const k of ['downtown', 'neon', 'coast', 'harbor'] as const) {
      const m = matMap[k];
      const set = toDay ? dayFacadeSets[k] : facadeSets[k];
      m.map = set.map;
      m.roughnessMap = set.roughnessMap;
      m.bumpMap = set.bumpMap;
      m.emissiveMap = facadeSets[k].emissiveMap;
    }
    skyline.skyTowerMat.map = toDay ? dayFacadeSets.downtown.map : facadeSets.downtown.map;
    skyline.skyTowerMat.emissiveMap = facadeSets.downtown.emissiveMap;
    retailMatWarm.map = toDay ? dayStorefrontWarm : storefrontTex.map;
    retailMatWarm.emissiveMap = storefrontTex.emissiveMap;
    retailMatCool.map = toDay ? dayStorefrontCool : storefrontCyan.map;
    retailMatCool.emissiveMap = storefrontCyan.emissiveMap;
  };

  const applyTimeOfDay = (weather: WeatherMode) => {
    const isDay = weather === 'day';
    const isSunset = weather === 'sunset';
    const isNight = !isDay && !isSunset;
    swapTowerMaps(isDay);
    for (const nm of nightOnlyMeshes) nm.visible = !isDay;
    for (const mg of eventMarkers.values()) {
      const ring = mg.children[0] as THREE.Mesh | undefined;
      const beam = mg.children[1] as THREE.Mesh | undefined;
      if (ring && ring.material instanceof THREE.MeshBasicMaterial) ring.material.opacity = isDay ? 0.34 : 0.72;
      if (beam) beam.visible = !isDay;
    }
    const wetness = weather === 'heavy-rain' ? 1.0 : weather === 'light-rain' ? 0.72 : 0.0;
    sky.uniforms.uNightFactor.value = isNight ? 1.0 : 0.0;
    sky.uniforms.uWetness.value = wetness;
    roads.updateRipples(0, wetness);

    if (isDay) {
      sky.uniforms.uTop.value.setHex(0x2878de);
      sky.uniforms.uMid.value.setHex(0x74b9f6);
      sky.uniforms.uHorizon.value.setHex(0xe5f0fa);
      sky.uniforms.uGlow.value.setHex(0xfff4d6);
      sky.uniforms.uSunColor.value.setHex(0xfff8de);
      sky.uniforms.uSunDir.value.set(0.46, 0.56, -0.68).normalize();
      sky.uniforms.uDayMix.value = 1.0;
      roads.groundMat.color.setHex(0x727d86);
      roads.oceanUniforms.uDeepColor.value.setHex(0x043a66);
      roads.oceanUniforms.uShallowColor.value.setHex(0x0c7db5);
      roads.oceanUniforms.uSkyColor.value.setHex(0x88c4f4);
      roads.oceanUniforms.uSunColor.value.setHex(0xfff4d6);
      roads.oceanUniforms.uSunDir.value.set(0.46, 0.56, -0.68).normalize();
      roads.oceanUniforms.uDayMix.value = 1.0;
      roads.seawallMat.color.setHex(0xa8b2be);
      sidewalkMat.color.setHex(0xbec3c7);
      curbMat.color.setHex(0x767e88);
      roads.nsRoadMat.color.setHex(0x7b8390);
      roads.ewRoadMat.color.setHex(0x7b8390);
      roads.nsRoadMat.roughness = 0.96;
      roads.ewRoadMat.roughness = 0.96;
      roads.nsRoadMat.envMapIntensity = 0.08;
      roads.ewRoadMat.envMapIntensity = 0.08;
      roads.interMat.color.setHex(0x424954);
      roads.interMat.roughness = 0.96;
      roads.interMat.envMapIntensity = 0.08;
      canopyMat.color.setHex(0xcbe8bf);
      trunkMat.color.setHex(0xd4c3b2);
      finMat.color.setHex(0xb3becb);
      corniceMat.color.setHex(0xc8d0da);
      roofHvacMat.color.setHex(0x9ca6b2);
      awningMat.color.setHex(0x3a4654);
      skyline.bridgeSteelMat.color.setHex(0xa2afc0);
      skyline.bridgeDeckLightMat.color.setHex(0xdbe4ef);
      street.shelterAdMat.color.setHex(0xd8e0e8);
      street.bulbMat.color.setHex(0xd1dae4);
      matMap.downtown.color.setHex(0xf2f6fa);
      matMap.neon.color.setHex(0xedeef5);
      matMap.coast.color.setHex(0xf7f5ef);
      matMap.harbor.color.setHex(0xe3ded7);
      matMap.mountain.color.setHex(0x5d7663);
      for (const k of ['downtown', 'neon', 'coast', 'harbor'] as const) {
        matMap[k].emissiveIntensity = 0.0;
        matMap[k].metalness = 0.36;
        matMap[k].roughness = 0.62;
        matMap[k].envMapIntensity = 1.05;
      }
      skyline.skyTowerMat.color.setHex(0xc9d7e6);
      skyline.skyTowerMat.emissiveIntensity = 0.0;
      retailMatWarm.emissiveIntensity = 0.0;
      retailMatCool.emissiveIntensity = 0.0;
      street.halos.visible = false;
      street.shaftsA.visible = false;
      street.shaftsB.visible = false;
      street.pools.visible = false;
    } else if (isSunset) {
      sky.uniforms.uTop.value.setHex(0x2d356b);
      sky.uniforms.uMid.value.setHex(0xa85772);
      sky.uniforms.uHorizon.value.setHex(0xf9b476);
      sky.uniforms.uGlow.value.setHex(0xf97316);
      sky.uniforms.uSunColor.value.setHex(0xffd28a);
      sky.uniforms.uSunDir.value.set(-0.55, 0.16, -0.82).normalize();
      sky.uniforms.uDayMix.value = 0.55;
      roads.groundMat.color.setHex(0x2b2d3c);
      roads.oceanUniforms.uDeepColor.value.setHex(0x0e1d3a);
      roads.oceanUniforms.uShallowColor.value.setHex(0x3a4968);
      roads.oceanUniforms.uSkyColor.value.setHex(0xe89b72);
      roads.oceanUniforms.uSunColor.value.setHex(0xffc978);
      roads.oceanUniforms.uSunDir.value.set(-0.55, 0.16, -0.82).normalize();
      roads.oceanUniforms.uDayMix.value = 0.55;
      roads.seawallMat.color.setHex(0x646b7d);
      sidewalkMat.color.setHex(0x9ca3af);
      curbMat.color.setHex(0x6b7280);
      roads.nsRoadMat.color.setHex(0x6b7280);
      roads.ewRoadMat.color.setHex(0x6b7280);
      roads.nsRoadMat.roughness = 0.78;
      roads.ewRoadMat.roughness = 0.78;
      roads.nsRoadMat.envMapIntensity = 0.25;
      roads.ewRoadMat.envMapIntensity = 0.25;
      roads.interMat.color.setHex(0x262933);
      canopyMat.color.setHex(0x889e78);
      trunkMat.color.setHex(0x998070);
      finMat.color.setHex(0x4a5568);
      corniceMat.color.setHex(0x64748b);
      roofHvacMat.color.setHex(0x475569);
      awningMat.color.setHex(0x1f2937);
      skyline.bridgeSteelMat.color.setHex(0x475569);
      skyline.bridgeDeckLightMat.color.setHex(0xffd199);
      street.shelterAdMat.color.setHex(0xfde68a);
      street.bulbMat.color.setHex(0xffffff);
      matMap.downtown.color.setHex(0xbfd0e8);
      matMap.neon.color.setHex(0xd4c2eb);
      matMap.coast.color.setHex(0xbfd8ed);
      matMap.harbor.color.setHex(0x9ea8b8);
      matMap.mountain.color.setHex(0x2f3548);
      for (const k of ['downtown', 'neon', 'coast', 'harbor'] as const) {
        matMap[k].metalness = 0.58;
        matMap[k].roughness = 0.72;
        matMap[k].envMapIntensity = 0.85;
      }
      matMap.downtown.emissiveIntensity = 0.5;
      matMap.neon.emissiveIntensity = 0.65;
      matMap.coast.emissiveIntensity = 0.45;
      matMap.harbor.emissiveIntensity = 0.4;
      skyline.skyTowerMat.color.setHex(0x4a5578);
      skyline.skyTowerMat.emissiveIntensity = 0.35;
      retailMatWarm.emissiveIntensity = 0.65;
      retailMatCool.emissiveIntensity = 0.55;
      street.halos.visible = true;
      street.shaftsA.visible = true;
      street.shaftsB.visible = true;
      street.pools.visible = true;
    } else {
      sky.uniforms.uTop.value.setHex(0x02050f);
      sky.uniforms.uMid.value.setHex(0x09132a);
      sky.uniforms.uHorizon.value.setHex(0x162444);
      sky.uniforms.uGlow.value.setHex(0x2d1f47);
      sky.uniforms.uSunColor.value.setHex(0x93c5fd);
      sky.uniforms.uSunDir.value.set(0.4, 0.45, -0.8).normalize();
      sky.uniforms.uDayMix.value = 0.0;
      roads.groundMat.color.setHex(0x060912);
      roads.oceanUniforms.uDeepColor.value.setHex(0x020814);
      roads.oceanUniforms.uShallowColor.value.setHex(0x061f38);
      roads.oceanUniforms.uSkyColor.value.setHex(0x132240);
      roads.oceanUniforms.uSunColor.value.setHex(0x93c5fd);
      roads.oceanUniforms.uSunDir.value.set(0.4, 0.45, -0.8).normalize();
      roads.oceanUniforms.uDayMix.value = 0.0;
      roads.seawallMat.color.setHex(0x161d29);
      sidewalkMat.color.setHex(0xffffff);
      curbMat.color.setHex(0x333c4a);
      roads.nsRoadMat.color.setHex(0xbec3cc);
      roads.ewRoadMat.color.setHex(0xbec3cc);
      roads.nsRoadMat.roughness = 0.8;
      roads.ewRoadMat.roughness = 0.8;
      roads.nsRoadMat.envMapIntensity = 0.24;
      roads.ewRoadMat.envMapIntensity = 0.24;
      roads.interMat.color.setHex(0x0e1116);
      canopyMat.color.setHex(0x4a6948);
      trunkMat.color.setHex(0x635042);
      finMat.color.setHex(0x263142);
      corniceMat.color.setHex(0x2d3748);
      roofHvacMat.color.setHex(0x1e2633);
      awningMat.color.setHex(0x1f2937);
      skyline.bridgeSteelMat.color.setHex(0x222c3c);
      skyline.bridgeDeckLightMat.color.setHex(0xffd199);
      street.shelterAdMat.color.setHex(0xfde68a);
      street.bulbMat.color.setHex(0xffffff);
      matMap.downtown.color.setHex(0xdce3ed);
      matMap.neon.color.setHex(0xdce3ed);
      matMap.coast.color.setHex(0xdce3ed);
      matMap.harbor.color.setHex(0xdce3ed);
      matMap.mountain.color.setHex(0x1a2130);
      for (const k of ['downtown', 'neon', 'coast', 'harbor'] as const) {
        matMap[k].metalness = 0.58;
        matMap[k].roughness = 0.72;
        matMap[k].envMapIntensity = 0.85;
      }
      matMap.downtown.emissiveIntensity = isNight ? 1.15 : 0.06;
      matMap.neon.emissiveIntensity = 1.25;
      matMap.coast.emissiveIntensity = 1.1;
      matMap.harbor.emissiveIntensity = 0.9;
      skyline.skyTowerMat.color.setHex(0x162238);
      skyline.skyTowerMat.emissiveIntensity = 0.42;
      retailMatWarm.emissiveIntensity = 1.05;
      retailMatCool.emissiveIntensity = 1.0;
      street.halos.visible = true;
      street.shaftsA.visible = true;
      street.shaftsB.visible = true;
      street.pools.visible = true;
    }
  };
  applyTimeOfDay('day');

  return {
    group,
    colliders,
    eventMarkers,
    animatedBillboards,
    waterMesh: roads.waterMesh,
    skyMesh: sky.mesh,
    beaconLights,
    skyUniforms: sky.uniforms,
    applyTimeOfDay,
    updatePedestrians,
    updateTrafficSignals,
    updateWorldLife: (elapsed: number, weather: WeatherMode, lightningFlash = 0, sunsetFactor?: number, stormFactor?: number) => {
      const wet = weather === 'heavy-rain' ? 1.0 : weather === 'light-rain' ? 0.72 : 0.0;
      roads.updateRipples(elapsed, wet);
      roads.updateOcean(elapsed, wet, lightningFlash);
      harbor.updateCranes(elapsed);
      neonSteam.update(elapsed);
      airportTower.update(elapsed);
      downtownLandmarks.update(elapsed);
      coastLandmarks.update(elapsed);
      verticalStructs.update(elapsed);
      sky.uniforms.uTime.value = elapsed;
      sky.uniforms.uLightning.value = lightningFlash;
      sky.uniforms.uSunsetFactor.value = sunsetFactor ?? (weather === 'sunset' ? 1 : 0);
      sky.uniforms.uStormFactor.value = stormFactor ?? (weather === 'heavy-rain' ? 1 : weather === 'light-rain' ? 0.5 : 0);
    },
    getSignalPhase: getTrafficSignalPhase,
    dispose: () => {
      for (const d of disposables) d.dispose();
    },
  };
}
