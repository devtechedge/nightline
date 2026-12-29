import * as THREE from 'three';
import {
  getCityBlocks,
  ROAD_GRID_LINES,
  ROAD_WIDTH,
  WORLD_HALF_SIZE,
} from '@/lib/data/districts';
import {
  createAsphaltTextures,
  createBarkTexture,
  createBillboardTexture,
  createBuildingFacadeTextures,
  createContactShadowTexture,
  createDayFacadeTextures,
  createDayStorefrontTexture,
  createLampHaloTexture,
  createLeafClusterTexture,
  createLightShaftTexture,
  createSidewalkTexture,
  createStorefrontTexture,
  createUnderglowTexture,
} from '@/lib/game/textures';
import { ColliderAABB } from '@/lib/game/physics';
import { RACE_EVENTS } from '@/lib/data/events';

import { WeatherMode } from '@/lib/game/types';

export interface CityBuildResult {
  group: THREE.Group;
  colliders: ColliderAABB[];
  eventMarkers: Map<string, THREE.Group>;
  animatedBillboards: THREE.Mesh[];
  waterMesh: THREE.Mesh;
  skyMesh: THREE.Mesh;
  beaconLights: THREE.Mesh[];
  applyTimeOfDay: (weather: WeatherMode) => void;
  updatePedestrians: (dt: number, elapsed: number, camX?: number, camZ?: number) => void;
  updateTrafficSignals: (elapsed: number) => void;
  dispose: () => void;
}

function createSeededRandom(seed: number): () => number {
  let s = seed >>> 0;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

function buildSkyDome(): {
  mesh: THREE.Mesh;
  uniforms: {
    uTop: { value: THREE.Color };
    uMid: { value: THREE.Color };
    uHorizon: { value: THREE.Color };
    uGlow: { value: THREE.Color };
    uSunColor: { value: THREE.Color };
    uSunDir: { value: THREE.Vector3 };
    uDayMix: { value: number };
  };
  dispose: () => void;
} {
  const geo = new THREE.SphereGeometry(1750, 32, 20);
  const uniforms = {
    uTop: { value: new THREE.Color(0x1f72dc) },
    uMid: { value: new THREE.Color(0x6db5f5) },
    uHorizon: { value: new THREE.Color(0xe3f1fc) },
    uGlow: { value: new THREE.Color(0xfff4d6) },
    uSunColor: { value: new THREE.Color(0xfff7dc) },
    uSunDir: { value: new THREE.Vector3(0.45, 0.52, -0.72).normalize() },
    uDayMix: { value: 1.0 },
  };
  const mat = new THREE.ShaderMaterial({
    side: THREE.BackSide,
    depthWrite: false,
    uniforms,
    vertexShader: /* glsl */ `
      varying vec3 vWorldDir;
      void main() {
        vec4 wp = modelMatrix * vec4(position, 1.0);
        vWorldDir = normalize(position);
        gl_Position = projectionMatrix * viewMatrix * wp;
      }
    `,
    fragmentShader: /* glsl */ `
      uniform vec3 uTop;
      uniform vec3 uMid;
      uniform vec3 uHorizon;
      uniform vec3 uGlow;
      uniform vec3 uSunColor;
      uniform vec3 uSunDir;
      uniform float uDayMix;
      varying vec3 vWorldDir;

      float hash(vec2 p) {
        return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453123);
      }
      float vnoise(vec2 p) {
        vec2 i = floor(p);
        vec2 f = fract(p);
        f = f * f * (3.0 - 2.0 * f);
        float a = hash(i);
        float b = hash(i + vec2(1.0, 0.0));
        float c = hash(i + vec2(0.0, 1.0));
        float d = hash(i + vec2(1.0, 1.0));
        return mix(mix(a, b, f.x), mix(c, d, f.x), f.y);
      }
      float fbm(vec2 p) {
        float v = 0.0;
        float a = 0.5;
        for (int i = 0; i < 4; i++) {
          v += a * vnoise(p);
          p *= 2.03;
          a *= 0.5;
        }
        return v;
      }

      void main() {
        vec3 dir = normalize(vWorldDir);
        float h = clamp(dir.y, 0.0, 1.0);
        vec3 col = mix(uHorizon, uMid, smoothstep(0.0, 0.28, h));
        col = mix(col, uTop, smoothstep(0.24, 0.82, h));

        // Sun / moon glow + horizon atmospheric scatter
        float sunAmt = max(0.0, dot(dir, normalize(uSunDir)));
        col += uGlow * exp(-h * 8.0) * (0.28 + 0.35 * uDayMix);
        col += uSunColor * pow(sunAmt, 12.0) * 0.28 * (0.35 + 0.65 * uDayMix);
        col += uSunColor * smoothstep(0.9965, 0.9992, sunAmt) * (0.2 + 0.95 * uDayMix);

        // Soft sunlit cumulus clouds in daytime & sunset
        if (uDayMix > 0.15 && h > 0.05) {
          vec2 cuv = dir.xz / (h + 0.22) * 1.65;
          float n = fbm(cuv + vec2(1.4, -0.7));
          float clouds = smoothstep(0.51, 0.78, n) * smoothstep(0.05, 0.22, h) * smoothstep(0.98, 0.45, h);
          vec3 cloudCol = mix(vec3(0.86, 0.91, 0.96), vec3(1.0, 0.99, 0.97), 0.5 + 0.5 * sunAmt);
          col = mix(col, cloudCol, clouds * 0.76 * uDayMix);
        }

        // Subtle high-altitude stars only at night
        if (uDayMix < 0.25 && h > 0.14) {
          vec2 uv = floor(dir.xz / (h + 0.25) * 190.0);
          float s = hash(uv);
          if (s > 0.9965) {
            col += vec3(0.75, 0.85, 1.0) * smoothstep(0.14, 0.42, h) * 0.65 * (1.0 - uDayMix * 4.0);
          }
        }
        gl_FragColor = vec4(col, 1.0);
      }
    `,
  });
  const mesh = new THREE.Mesh(geo, mat);
  mesh.frustumCulled = false;
  return {
    mesh,
    uniforms,
    dispose: () => {
      geo.dispose();
      mat.dispose();
    },
  };
}

export function buildVesperCity(maxAniso: number): CityBuildResult {
  const group = new THREE.Group();
  const colliders: ColliderAABB[] = [];
  const eventMarkers = new Map<string, THREE.Group>();
  const animatedBillboards: THREE.Mesh[] = [];
  const beaconLights: THREE.Mesh[] = [];
  const disposables: { dispose: () => void }[] = [];

  const rand = createSeededRandom(202607);

  // 0. Atmospheric Night Sky Dome
  const sky = buildSkyDome();
  group.add(sky.mesh);
  disposables.push(sky);

  // 1. Extended Ground + Dark Reflective Bay Water
  const groundMat = new THREE.MeshStandardMaterial({
    color: 0x060912,
    roughness: 0.9,
    metalness: 0.08,
    envMapIntensity: 0.35,
  });
  const ground = new THREE.Mesh(new THREE.PlaneGeometry(WORLD_HALF_SIZE * 2.2, WORLD_HALF_SIZE * 2.2), groundMat);
  ground.rotation.x = -Math.PI / 2;
  ground.position.y = -0.06;
  ground.receiveShadow = true;
  group.add(ground);

  const waterMat = new THREE.MeshStandardMaterial({
    color: 0x030c18,
    roughness: 0.14,
    metalness: 0.88,
    envMapIntensity: 0.9,
  });
  const waterMesh = new THREE.Mesh(new THREE.PlaneGeometry(4400, 4400), waterMat);
  waterMesh.rotation.x = -Math.PI / 2;
  waterMesh.position.y = -0.4;
  group.add(waterMesh);

  // Concrete coastal seawall with glowing subtle marker caps
  const seawallMat = new THREE.MeshStandardMaterial({ color: 0x161d29, roughness: 0.85, metalness: 0.15 });
  const wallLen = WORLD_HALF_SIZE * 2 + 8;
  const wallConfigs: [number, number, number, number][] = [
    [0, -WORLD_HALF_SIZE, wallLen, 4],
    [0, WORLD_HALF_SIZE, wallLen, 4],
    [-WORLD_HALF_SIZE, 0, 4, wallLen],
    [WORLD_HALF_SIZE, 0, 4, wallLen],
  ];
  for (const [wx, wz, ww, wd] of wallConfigs) {
    const wall = new THREE.Mesh(new THREE.BoxGeometry(ww, 2.2, wd), seawallMat);
    wall.position.set(wx, 1.0, wz);
    group.add(wall);
    colliders.push({
      minX: wx - ww * 0.5,
      maxX: wx + ww * 0.5,
      minZ: wz - wd * 0.5,
      maxZ: wz + wd * 0.5,
      height: 2.2,
    });
  }

  // 2. High-Resolution Wet Asphalt Road Network (with Bump & Organic Puddle Roughness Maps)
  const asphalt = createAsphaltTextures(maxAniso);
  disposables.push(asphalt.map, asphalt.roughnessMap, asphalt.bumpMap);

  const roadLength = WORLD_HALF_SIZE * 2;
  const nsMap = asphalt.map.clone();
  nsMap.needsUpdate = true;
  nsMap.repeat.set(1, roadLength / 30);

  const ewMap = asphalt.map.clone();
  ewMap.needsUpdate = true;
  ewMap.repeat.set(1, roadLength / 30);

  asphalt.roughnessMap.repeat.set(1, roadLength / 36);
  asphalt.bumpMap.repeat.set(1, roadLength / 18);

  const nsRoadMat = new THREE.MeshStandardMaterial({
    color: 0xbec3cc,
    map: nsMap,
    roughnessMap: asphalt.roughnessMap,
    bumpMap: asphalt.bumpMap,
    bumpScale: 0.045,
    roughness: 0.8,
    metalness: 0.14,
    envMapIntensity: 0.24,
    polygonOffset: true,
    polygonOffsetFactor: -1,
  });
  const ewRoadMat = new THREE.MeshStandardMaterial({
    color: 0xbec3cc,
    map: ewMap,
    roughnessMap: asphalt.roughnessMap,
    bumpMap: asphalt.bumpMap,
    bumpScale: 0.045,
    roughness: 0.8,
    metalness: 0.14,
    envMapIntensity: 0.24,
    polygonOffset: true,
    polygonOffsetFactor: -2,
  });
  disposables.push(nsMap, ewMap, nsRoadMat, ewRoadMat);

  const nsGeo = new THREE.PlaneGeometry(ROAD_WIDTH, roadLength);
  for (const lineX of ROAD_GRID_LINES) {
    const road = new THREE.Mesh(nsGeo, nsRoadMat);
    road.rotation.x = -Math.PI / 2;
    road.position.set(lineX, 0.015, 0);
    road.receiveShadow = true;
    group.add(road);
  }
  for (const lineZ of ROAD_GRID_LINES) {
    const road = new THREE.Mesh(nsGeo, ewRoadMat);
    road.rotation.x = -Math.PI / 2;
    road.rotation.z = Math.PI / 2;
    road.position.set(0, 0.028, lineZ);
    road.receiveShadow = true;
    group.add(road);
  }

  // Clean intersections + crisp zebra crosswalk stripes
  const interMat = new THREE.MeshStandardMaterial({
    color: 0x0e1116,
    roughnessMap: asphalt.roughnessMap,
    bumpMap: asphalt.bumpMap,
    bumpScale: 0.04,
    roughness: 0.82,
    metalness: 0.14,
    envMapIntensity: 0.22,
  });
  const interGeo = new THREE.PlaneGeometry(ROAD_WIDTH + 0.5, ROAD_WIDTH + 0.5);
  const stripeGeo = new THREE.PlaneGeometry(1.1, 3.6);
  const stripeMat = new THREE.MeshBasicMaterial({ color: 0xcbd5e1, transparent: true, opacity: 0.65 });
  const crosswalkTransforms: THREE.Matrix4[] = [];
  const dummy = new THREE.Object3D();

  for (const ix of ROAD_GRID_LINES) {
    for (const iz of ROAD_GRID_LINES) {
      const pad = new THREE.Mesh(interGeo, interMat);
      pad.rotation.x = -Math.PI / 2;
      pad.position.set(ix, 0.038, iz);
      group.add(pad);

      // 4 crosswalks framing each intersection
      for (const s of [-7.5, -4.5, -1.5, 1.5, 4.5, 7.5]) {
        dummy.rotation.set(-Math.PI / 2, 0, 0);
        dummy.scale.set(1, 1, 1);
        dummy.position.set(ix + s, 0.044, iz - ROAD_WIDTH * 0.5 - 1.2);
        dummy.updateMatrix();
        crosswalkTransforms.push(dummy.matrix.clone());
        dummy.position.set(ix + s, 0.044, iz + ROAD_WIDTH * 0.5 + 1.2);
        dummy.updateMatrix();
        crosswalkTransforms.push(dummy.matrix.clone());
        dummy.rotation.set(-Math.PI / 2, 0, Math.PI / 2);
        dummy.position.set(ix - ROAD_WIDTH * 0.5 - 1.2, 0.044, iz + s);
        dummy.updateMatrix();
        crosswalkTransforms.push(dummy.matrix.clone());
        dummy.position.set(ix + ROAD_WIDTH * 0.5 + 1.2, 0.044, iz + s);
        dummy.updateMatrix();
        crosswalkTransforms.push(dummy.matrix.clone());
      }
    }
  }
  const crosswalks = new THREE.InstancedMesh(stripeGeo, stripeMat, crosswalkTransforms.length);
  for (let i = 0; i < crosswalkTransforms.length; i++) {
    crosswalks.setMatrixAt(i, crosswalkTransforms[i]);
  }
  crosswalks.instanceMatrix.needsUpdate = true;
  crosswalks.computeBoundingSphere();
  group.add(crosswalks);

  // 3. Raised Concrete Sidewalks per City Block + Architectural Setback Skyscrapers
  const sidewalkTex = createSidewalkTexture();
  sidewalkTex.wrapS = THREE.RepeatWrapping;
  sidewalkTex.wrapT = THREE.RepeatWrapping;
  sidewalkTex.repeat.set(8, 8);
  disposables.push(sidewalkTex);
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
    storefrontTex.map,
    storefrontTex.emissiveMap,
    storefrontCyan.map,
    storefrontCyan.emissiveMap,
    dayStorefrontWarm,
    dayStorefrontCool,
  );
  for (const s of Object.values(facadeSets)) {
    disposables.push(s.map, s.emissiveMap, s.roughnessMap, s.bumpMap);
  }
  for (const s of Object.values(dayFacadeSets)) {
    disposables.push(s.map, s.roughnessMap, s.bumpMap);
  }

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

  const matMap: Record<string, THREE.MeshStandardMaterial> = {
    downtown: makeTowerMat(facadeSets.downtown, 1.15),
    neon: makeTowerMat(facadeSets.neon, 1.25),
    coast: makeTowerMat(facadeSets.coast, 1.1),
    harbor: makeTowerMat(facadeSets.harbor, 0.9),
    mountain: new THREE.MeshStandardMaterial({ color: 0x1a2130, roughness: 0.88, metalness: 0.12 }),
  };

  // Multiple distinct architectural tower geometries (NOT uniform boxes!)
  const boxGeo = new THREE.BoxGeometry(1, 1, 1);
  const octGeo = new THREE.CylinderGeometry(0.45, 0.52, 1, 8);
  const cylGeo = new THREE.CylinderGeometry(0.48, 0.5, 1, 16);
  const taperGeo = new THREE.CylinderGeometry(0.36, 0.54, 1, 4);
  taperGeo.rotateY(Math.PI / 4);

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
  const awningMat = new THREE.MeshStandardMaterial({
    color: 0x1f2937,
    roughness: 0.2,
    metalness: 0.85,
    envMapIntensity: 0.9,
  });
  const finMat = new THREE.MeshStandardMaterial({ color: 0x263142, roughness: 0.42, metalness: 0.72 });
  const corniceMat = new THREE.MeshStandardMaterial({ color: 0x2d3748, roughness: 0.65, metalness: 0.35 });
  const roofHvacMat = new THREE.MeshStandardMaterial({ color: 0x1e2633, roughness: 0.72, metalness: 0.4 });
  const storefrontMat = new THREE.MeshBasicMaterial({ color: 0xffffff });
  const beaconMat = new THREE.MeshBasicMaterial({ color: 0xf43f5e });
  const spireMat = new THREE.MeshStandardMaterial({ color: 0x64748b, roughness: 0.3, metalness: 0.88 });

  type InstXform = { pos: THREE.Vector3; scale: THREE.Vector3; rotY?: number };
  const shapeBuckets: Record<string, Record<'box' | 'oct' | 'cyl' | 'taper', InstXform[]>> = {
    downtown: { box: [], oct: [], cyl: [], taper: [] },
    neon: { box: [], oct: [], cyl: [], taper: [] },
    coast: { box: [], oct: [], cyl: [], taper: [] },
    harbor: { box: [], oct: [], cyl: [], taper: [] },
    mountain: { box: [], oct: [], cyl: [], taper: [] },
  };
  const podiumsWarm: InstXform[] = [];
  const podiumsCool: InstXform[] = [];
  const podiumsCyl: InstXform[] = [];
  const awnings: InstXform[] = [];
  const cornerFins: InstXform[] = [];
  const cornicesBox: InstXform[] = [];
  const cornicesOct: InstXform[] = [];
  const cornicesCyl: InstXform[] = [];
  const storefrontBands: { x: number; y: number; z: number; sx: number; sz: number; color: string }[] = [];
  const crownStripsBox: { x: number; y: number; z: number; sx: number; sz: number; color: string }[] = [];
  const crownRingsCyl: { x: number; y: number; z: number; diam: number; color: string }[] = [];
  const hvacUnits: InstXform[] = [];
  const verticalBlades: { x: number; y: number; z: number; h: number; color: string }[] = [];
  const spireCoords: { x: number; y: number; z: number; h: number }[] = [];
  const sidewalkBlocks: { x: number; z: number; w: number; d: number }[] = [];
  const waterTanks: InstXform[] = [];

  const blocks = getCityBlocks();
  for (const block of blocks) {
    const d = block.district;
    sidewalkBlocks.push({
      x: block.cx,
      z: block.cz,
      w: Math.max(20, block.width - 1),
      d: Math.max(20, block.depth - 1),
    });

    const isAirportStrip = d.id === 'airport' && block.cz > 260 && block.cx > 20;
    const count = isAirportStrip ? 2 : Math.max(4, Math.floor(6.8 * d.density));

    // Place a fuller ring of buildings closer to block street walls so sidewalks don't feel barren
    for (let i = 0; i < count; i++) {
      const subW = Math.max(24, Math.min(64, block.width * (0.28 + rand() * 0.24)));
      const subD = Math.max(24, Math.min(64, block.depth * (0.28 + rand() * 0.24)));
      const marginX = Math.max(0, block.width * 0.5 - subW * 0.5 - 3.5);
      const marginZ = Math.max(0, block.depth * 0.5 - subD * 0.5 - 3.5);
      const bx = block.cx + (i < 4 ? (i % 2 === 0 ? -1 : 1) * marginX * (0.72 + rand() * 0.28) : (rand() * 2 - 1) * marginX * 0.6);
      const bz = block.cz + (i < 4 ? (i < 2 ? -1 : 1) * marginZ * (0.72 + rand() * 0.28) : (rand() * 2 - 1) * marginZ * 0.6);
      const bh = d.buildingHeightRange[0] + rand() * (d.buildingHeightRange[1] - d.buildingHeightRange[0]);

      const bucket =
        d.style === 'skyscrapers'
          ? 'downtown'
          : d.style === 'neon'
            ? 'neon'
            : d.style === 'coastal'
              ? 'coast'
              : d.style === 'industrial' || d.style === 'airport'
                ? 'harbor'
                : 'mountain';

      // Select diverse architectural silhouette per tower
      const archRoll = rand();
      const shape: 'box' | 'oct' | 'cyl' | 'taper' =
        bucket === 'harbor' || bh < 24
          ? 'box'
          : archRoll < 0.36
            ? 'box'
            : archRoll < 0.58
              ? 'oct'
              : archRoll < 0.8
                ? 'cyl'
                : 'taper';

      const podH = Math.min(9.0, Math.max(5.5, bh * 0.16));
      const shaftH = bh - podH;

      // Ground-floor illuminated retail storefront podium + projecting rain awning matching footprint
      const diam = Math.min(subW, subD) * 0.96;
      if (shape === 'box') {
        const podTarget = (i + Math.round(bx)) % 2 === 0 ? podiumsWarm : podiumsCool;
        podTarget.push({
          pos: new THREE.Vector3(bx, podH * 0.5, bz),
          scale: new THREE.Vector3(subW + 2.4, podH, subD + 2.4),
        });
        awnings.push({
          pos: new THREE.Vector3(bx, podH * 0.66, bz),
          scale: new THREE.Vector3(subW + 5.2, 0.32, subD + 5.2),
        });
        cornicesBox.push({
          pos: new THREE.Vector3(bx, podH + 0.3, bz),
          scale: new THREE.Vector3(subW + 3.0, 0.58, subD + 3.0),
        });
      } else {
        podiumsCyl.push({
          pos: new THREE.Vector3(bx, podH * 0.5, bz),
          scale: new THREE.Vector3(diam * 1.08, podH, diam * 1.08),
        });
        cornicesCyl.push({
          pos: new THREE.Vector3(bx, podH + 0.3, bz),
          scale: new THREE.Vector3(diam * 1.12, 0.6, diam * 1.12),
        });
      }

      // Main sculpted tower shaft sitting atop podium
      if (shape === 'box') {
        shapeBuckets[bucket].box.push({
          pos: new THREE.Vector3(bx, podH + shaftH * 0.5, bz),
          scale: new THREE.Vector3(subW, shaftH, subD),
        });
        for (const sx of [-0.5, 0.5]) {
          for (const sz of [-0.5, 0.5]) {
            cornerFins.push({
              pos: new THREE.Vector3(bx + sx * (subW + 0.35), podH + shaftH * 0.5, bz + sz * (subD + 0.35)),
              scale: new THREE.Vector3(1.1, shaftH + 0.6, 1.1),
            });
          }
        }
        if (bh > 38 && rand() > 0.35) {
          const wingH = shaftH * (0.52 + rand() * 0.25);
          shapeBuckets[bucket].box.push({
            pos: new THREE.Vector3(bx + (rand() > 0.5 ? 1 : -1) * subW * 0.22, podH + wingH * 0.5, bz),
            scale: new THREE.Vector3(subW * 0.58, wingH, subD * 0.72),
          });
        }
      } else {
        const rotY = rand() * Math.PI * 0.5;
        shapeBuckets[bucket][shape].push({
          pos: new THREE.Vector3(bx, podH + shaftH * 0.5, bz),
          scale: new THREE.Vector3(diam, shaftH, diam),
          rotY,
        });
        // Silhouette-matched mid-shaft architectural spandrel band (zero protruding box corners!)
        if (shape === 'oct') {
          cornicesOct.push({
            pos: new THREE.Vector3(bx, podH + shaftH * 0.62, bz),
            scale: new THREE.Vector3(diam * 0.96, 0.85, diam * 0.96),
            rotY,
          });
        } else if (shape === 'cyl') {
          cornicesCyl.push({
            pos: new THREE.Vector3(bx, podH + shaftH * 0.62, bz),
            scale: new THREE.Vector3(diam * 1.0, 0.85, diam * 1.0),
          });
        }
        // Tapered diamond prism gets NO overhanging mid-band so slope stays razor-clean
      }

      // Stepped architectural crown setback / observation lantern matching parent silhouette!
      if (bh > 40) {
        const crownH = Math.min(24, bh * 0.22);
        if (shape === 'box') {
          shapeBuckets[bucket].box.push({
            pos: new THREE.Vector3(bx, bh + crownH * 0.5, bz),
            scale: new THREE.Vector3(subW * 0.64, crownH, subD * 0.64),
          });
          cornicesBox.push({
            pos: new THREE.Vector3(bx, bh + 0.3, bz),
            scale: new THREE.Vector3(subW * 0.98, 0.62, subD * 0.98),
          });
          crownStripsBox.push({
            x: bx,
            y: bh + crownH + 0.22,
            z: bz,
            sx: subW * 0.66,
            sz: subD * 0.66,
            color: d.accentColor,
          });
          hvacUnits.push({
            pos: new THREE.Vector3(bx, bh + crownH + 1.8, bz),
            scale: new THREE.Vector3(subW * 0.26, 3.0, subD * 0.26),
          });
        } else {
          // Circular/octagonal/tapered crown radius stays cleanly INSIDE top radius of shaft
          const topRatio = shape === 'taper' ? 0.52 : shape === 'oct' ? 0.64 : 0.66;
          const crownDiam = diam * topRatio;
          const crownShape = shape === 'oct' ? 'oct' : 'cyl';
          shapeBuckets[bucket][crownShape].push({
            pos: new THREE.Vector3(bx, bh + crownH * 0.5, bz),
            scale: new THREE.Vector3(crownDiam, crownH, crownDiam),
          });
          cornicesCyl.push({
            pos: new THREE.Vector3(bx, bh + 0.3, bz),
            scale: new THREE.Vector3(crownDiam * 1.12, 0.68, crownDiam * 1.12),
          });
          crownRingsCyl.push({
            x: bx,
            y: bh + crownH + 0.16,
            z: bz,
            diam: crownDiam * 0.98,
            color: d.accentColor,
          });
          hvacUnits.push({
            pos: new THREE.Vector3(bx, bh + crownH + 1.7, bz),
            scale: new THREE.Vector3(crownDiam * 0.36, 2.8, crownDiam * 0.36),
          });
        }
        if (bh > 68 && rand() > 0.32) {
          spireCoords.push({ x: bx, y: bh + crownH + 2.8, z: bz, h: 18 + rand() * 28 });
        }
      } else {
        cornicesBox.push({
          pos: new THREE.Vector3(bx, bh + 0.28, bz),
          scale: new THREE.Vector3(subW * 1.02, 0.56, subD * 1.02),
        });
        hvacUnits.push({
          pos: new THREE.Vector3(bx + (rand() - 0.5) * subW * 0.24, bh + 1.4, bz),
          scale: new THREE.Vector3(5.2, 2.6, 4.4),
        });
        if (rand() > 0.45) {
          waterTanks.push({
            pos: new THREE.Vector3(bx - subW * 0.22, bh + 3.0, bz - subD * 0.18),
            scale: new THREE.Vector3(3.4, 3.6, 3.4),
          });
        }
      }

      // Subtle glowing storefront frieze band (box podiums only)
      if (shape === 'box' && i % 2 === 0 && (bucket === 'downtown' || bucket === 'neon')) {
        storefrontBands.push({
          x: bx,
          y: podH + 0.65,
          z: bz,
          sx: subW + 2.7,
          sz: subD + 2.7,
          color: d.accentColor,
        });
      }

      // Flush vertical architectural signage fin on select downtown / Neon Quarter box towers
      if ((bucket === 'downtown' || bucket === 'neon') && shape === 'box' && bh > 32 && rand() > 0.58) {
        const edgeX = bx + (rand() > 0.5 ? subW * 0.5 + 0.16 : -subW * 0.5 - 0.16);
        verticalBlades.push({
          x: edgeX,
          y: podH + shaftH * 0.42,
          z: bz + (rand() - 0.5) * subD * 0.28,
          h: Math.min(18, shaftH * 0.34),
          color: d.accentColor,
        });
      }

      colliders.push({
        minX: bx - subW * 0.5 - 1.5,
        maxX: bx + subW * 0.5 + 1.5,
        minZ: bz - subD * 0.5 - 1.5,
        maxZ: bz + subD * 0.5 + 1.5,
        height: bh,
      });
    }
  }

  // Instanced raised sidewalks + crisp concrete curb bevel frames
  const swMesh = new THREE.InstancedMesh(boxGeo, sidewalkMat, sidewalkBlocks.length);
  const curbMat = new THREE.MeshStandardMaterial({ color: 0x333c4a, roughness: 0.78, metalness: 0.1 });
  const curbMesh = new THREE.InstancedMesh(boxGeo, curbMat, sidewalkBlocks.length);
  swMesh.receiveShadow = true;
  for (let i = 0; i < sidewalkBlocks.length; i++) {
    const sb = sidewalkBlocks[i];
    dummy.position.set(sb.x, 0.12, sb.z);
    dummy.scale.set(sb.w, 0.28, sb.d);
    dummy.rotation.set(0, 0, 0);
    dummy.updateMatrix();
    swMesh.setMatrixAt(i, dummy.matrix);

    dummy.position.set(sb.x, 0.08, sb.z);
    dummy.scale.set(sb.w + 0.7, 0.2, sb.d + 0.7);
    dummy.updateMatrix();
    curbMesh.setMatrixAt(i, dummy.matrix);
  }
  swMesh.instanceMatrix.needsUpdate = true;
  curbMesh.instanceMatrix.needsUpdate = true;
  swMesh.computeBoundingSphere();
  curbMesh.computeBoundingSphere();
  group.add(swMesh, curbMesh);

  // Batch all diverse skyscraper geometry archetypes per district material
  const geoByShape: Record<'box' | 'oct' | 'cyl' | 'taper', THREE.BufferGeometry> = {
    box: boxGeo,
    oct: octGeo,
    cyl: cylGeo,
    taper: taperGeo,
  };
  for (const [key, shapes] of Object.entries(shapeBuckets)) {
    for (const shapeName of ['box', 'oct', 'cyl', 'taper'] as const) {
      const list = shapes[shapeName];
      if (list.length === 0) continue;
      const im = new THREE.InstancedMesh(geoByShape[shapeName], matMap[key], list.length);
      im.receiveShadow = true;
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
    }
  }

  // Helper to instantiate architectural trim batches
  const addInstBatch = (geo: THREE.BufferGeometry, mat: THREE.Material, list: InstXform[]) => {
    if (list.length === 0) return;
    const im = new THREE.InstancedMesh(geo, mat, list.length);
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

  addInstBatch(boxGeo, retailMatWarm, podiumsWarm);
  addInstBatch(boxGeo, retailMatCool, podiumsCool);
  addInstBatch(cylGeo, retailMatWarm, podiumsCyl);
  addInstBatch(boxGeo, awningMat, awnings);
  addInstBatch(boxGeo, finMat, cornerFins);
  addInstBatch(boxGeo, corniceMat, cornicesBox);
  addInstBatch(new THREE.CylinderGeometry(0.5, 0.5, 1, 8), corniceMat, cornicesOct);
  addInstBatch(new THREE.CylinderGeometry(0.5, 0.5, 1, 16), corniceMat, cornicesCyl);
  addInstBatch(boxGeo, roofHvacMat, hvacUnits);
  addInstBatch(new THREE.CylinderGeometry(0.5, 0.5, 1, 10), roofHvacMat, waterTanks);

  // Subtle architectural crown rims & vertical signage fins (tracked so sunny daylight hides artificial neon bars)
  const nightOnlyMeshes: THREE.Object3D[] = [];
  const tmpColor = new THREE.Color();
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

  buildNeonInst(storefrontBands.map((s) => ({ ...s, sy: 0.28 })), 0.82);
  buildNeonInst(crownStripsBox.map((s) => ({ ...s, sy: 0.34 })), 0.88);
  buildNeonInst(verticalBlades.map((s) => ({ x: s.x, y: s.y, z: s.z, sx: 0.42, sy: s.h, sz: 1.45, color: s.color })), 0.92);

  if (crownRingsCyl.length > 0) {
    const ringGeo = new THREE.TorusGeometry(0.49, 0.015, 6, 20);
    disposables.push(ringGeo);
    const ringIm = new THREE.InstancedMesh(ringGeo, storefrontMat, crownRingsCyl.length);
    for (let i = 0; i < crownRingsCyl.length; i++) {
      const r = crownRingsCyl[i];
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

  // Rooftop radio spires + blinking red aviation beacons
  const spireGeo = new THREE.CylinderGeometry(0.12, 0.36, 1, 6);
  const beaconGeo = new THREE.SphereGeometry(0.62, 8, 8);
  for (const sp of spireCoords) {
    const mast = new THREE.Mesh(spireGeo, spireMat);
    mast.scale.set(1, sp.h, 1);
    mast.position.set(sp.x, sp.y + sp.h * 0.5, sp.z);
    group.add(mast);

    const bLight = new THREE.Mesh(beaconGeo, beaconMat);
    bLight.position.set(sp.x, sp.y + sp.h, sp.z);
    group.add(bLight);
    beaconLights.push(bLight);
  }

  // 4. Modern Curved Cobra-Head LED Streetlamps + Projected Wet-Asphalt Light Pools!
  const lampPositions: { x: number; z: number; rotY: number; color: string }[] = [];
  for (const line of ROAD_GRID_LINES) {
    for (let d = -660; d <= 660; d += 76) {
      if (ROAD_GRID_LINES.some((cross) => Math.abs(d - cross) < 22)) continue;
      lampPositions.push({ x: line - ROAD_WIDTH * 0.5 - 1.3, z: d, rotY: 0, color: '#cfe8ff' });
      lampPositions.push({ x: line + ROAD_WIDTH * 0.5 + 1.3, z: d, rotY: Math.PI, color: '#ffe4b5' });
    }
  }
  const poleGeo = new THREE.CylinderGeometry(0.11, 0.18, 9.2, 8);
  const armGeo = new THREE.BoxGeometry(2.6, 0.12, 0.16);
  const poleMat = new THREE.MeshStandardMaterial({ color: 0x263142, roughness: 0.4, metalness: 0.85 });
  const bulbGeo = new THREE.BoxGeometry(1.15, 0.16, 0.42);
  const bulbMat = new THREE.MeshBasicMaterial({ color: 0xffffff });
  const haloTex = createLampHaloTexture();
  const shaftTex = createLightShaftTexture();
  const poolTex = createUnderglowTexture();
  disposables.push(haloTex, shaftTex, poolTex);

  // Soft radial fixture halo flare (no crisp geometric triangles!)
  const haloGeo = new THREE.PlaneGeometry(4.8, 4.8);
  const haloMat = new THREE.MeshBasicMaterial({
    map: haloTex,
    color: 0xffffff,
    transparent: true,
    opacity: 0.55,
    depthWrite: false,
    side: THREE.DoubleSide,
    blending: THREE.AdditiveBlending,
  });
  // Feathered crossed light-shaft cards fading smoothly to zero at side edges & bottom
  const shaftGeo = new THREE.PlaneGeometry(5.6, 8.6);
  const shaftMat = new THREE.MeshBasicMaterial({
    map: shaftTex,
    color: 0xffffff,
    transparent: true,
    opacity: 0.18,
    depthWrite: false,
    side: THREE.DoubleSide,
    blending: THREE.AdditiveBlending,
  });
  const poolGeo = new THREE.PlaneGeometry(24, 24);
  const poolMat = new THREE.MeshBasicMaterial({
    map: poolTex,
    color: 0xffffff,
    transparent: true,
    opacity: 0.14,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
  });

  const poles = new THREE.InstancedMesh(poleGeo, poleMat, lampPositions.length);
  const arms = new THREE.InstancedMesh(armGeo, poleMat, lampPositions.length);
  const bulbs = new THREE.InstancedMesh(bulbGeo, bulbMat, lampPositions.length);
  const halos = new THREE.InstancedMesh(haloGeo, haloMat, lampPositions.length);
  const shaftsA = new THREE.InstancedMesh(shaftGeo, shaftMat, lampPositions.length);
  const shaftsB = new THREE.InstancedMesh(shaftGeo, shaftMat, lampPositions.length);
  const pools = new THREE.InstancedMesh(poolGeo, poolMat, lampPositions.length);

  for (let i = 0; i < lampPositions.length; i++) {
    const lp = lampPositions[i];
    const dir = lp.rotY === 0 ? 1 : -1;

    dummy.rotation.set(0, lp.rotY, 0);
    dummy.scale.set(1, 1, 1);
    dummy.position.set(lp.x, 4.6, lp.z);
    dummy.updateMatrix();
    poles.setMatrixAt(i, dummy.matrix);

    dummy.position.set(lp.x + dir * 1.2, 9.15, lp.z);
    dummy.rotation.set(0, 0, dir * -0.14);
    dummy.updateMatrix();
    arms.setMatrixAt(i, dummy.matrix);

    dummy.position.set(lp.x + dir * 2.25, 9.0, lp.z);
    dummy.rotation.set(0, 0, 0);
    dummy.updateMatrix();
    bulbs.setMatrixAt(i, dummy.matrix);
    tmpColor.set(lp.color).multiplyScalar(1.4);
    bulbs.setColorAt(i, tmpColor);

    dummy.position.set(lp.x + dir * 2.25, 8.95, lp.z);
    dummy.rotation.set(0, 0, 0);
    dummy.updateMatrix();
    halos.setMatrixAt(i, dummy.matrix);
    tmpColor.set(lp.color);
    halos.setColorAt(i, tmpColor);

    dummy.position.set(lp.x + dir * 2.4, 4.8, lp.z);
    dummy.rotation.set(0, 0, 0);
    dummy.updateMatrix();
    shaftsA.setMatrixAt(i, dummy.matrix);
    shaftsA.setColorAt(i, tmpColor);

    dummy.rotation.set(0, Math.PI / 2, 0);
    dummy.updateMatrix();
    shaftsB.setMatrixAt(i, dummy.matrix);
    shaftsB.setColorAt(i, tmpColor);

    dummy.position.set(lp.x + dir * 4.6, 0.044, lp.z);
    dummy.rotation.set(-Math.PI / 2, 0, 0);
    dummy.updateMatrix();
    pools.setMatrixAt(i, dummy.matrix);
    pools.setColorAt(i, tmpColor);
  }
  for (const im of [poles, arms, bulbs, halos, shaftsA, shaftsB, pools]) {
    im.instanceMatrix.needsUpdate = true;
    if (im.instanceColor) im.instanceColor.needsUpdate = true;
    group.add(im);
  }

  // 4b. Grounded Street Furniture: Corner Protective Bollards, Modern Glass Bus Shelters & Planter Boxes
  const bollardGeo = new THREE.CylinderGeometry(0.11, 0.13, 1.05, 8);
  const bollardMat = new THREE.MeshStandardMaterial({ color: 0x3f4a5c, roughness: 0.4, metalness: 0.8 });
  const bollardCoords: [number, number][] = [];
  for (const ix of ROAD_GRID_LINES) {
    for (const iz of ROAD_GRID_LINES) {
      if (Math.abs(ix) === 480 || Math.abs(iz) === 480) continue;
      for (const sx of [-1, 1]) {
        for (const sz of [-1, 1]) {
          bollardCoords.push([ix + sx * (ROAD_WIDTH * 0.5 + 1.4), iz + sz * (ROAD_WIDTH * 0.5 + 1.4)]);
          bollardCoords.push([ix + sx * (ROAD_WIDTH * 0.5 + 3.2), iz + sz * (ROAD_WIDTH * 0.5 + 1.4)]);
          bollardCoords.push([ix + sx * (ROAD_WIDTH * 0.5 + 1.4), iz + sz * (ROAD_WIDTH * 0.5 + 3.2)]);
        }
      }
    }
  }
  const bollards = new THREE.InstancedMesh(bollardGeo, bollardMat, bollardCoords.length);
  for (let i = 0; i < bollardCoords.length; i++) {
    const bx = bollardCoords[i][0];
    const bz = bollardCoords[i][1];
    dummy.position.set(bx, 0.65, bz);
    dummy.rotation.set(0, 0, 0);
    dummy.scale.set(1, 1, 1);
    dummy.updateMatrix();
    bollards.setMatrixAt(i, dummy.matrix);
    // Low-height collider stops cars without blocking tall-building police LOS raycasts
    colliders.push({
      minX: bx - 0.22,
      maxX: bx + 0.22,
      minZ: bz - 0.22,
      maxZ: bz + 0.22,
      height: 1.05,
    });
  }
  bollards.instanceMatrix.needsUpdate = true;
  group.add(bollards);

  // Illuminated modern glass & steel bus shelters along core downtown/neon boulevards
  const shelterCoords: { x: number; z: number; rotY: number }[] = [];
  for (const line of [-240, 0, 240]) {
    for (const d of [-360, -120, 120, 360]) {
      shelterCoords.push({ x: line - ROAD_WIDTH * 0.5 - 2.6, z: d, rotY: Math.PI / 2 });
      shelterCoords.push({ x: line + ROAD_WIDTH * 0.5 + 2.6, z: d + 40, rotY: -Math.PI / 2 });
    }
  }
  const shelterRoofMat = new THREE.MeshStandardMaterial({ color: 0x263142, roughness: 0.35, metalness: 0.85 });
  const shelterAdMat = new THREE.MeshBasicMaterial({ color: 0xfde68a });
  const shelterRoofs = new THREE.InstancedMesh(new THREE.BoxGeometry(5.2, 0.22, 2.2), shelterRoofMat, shelterCoords.length);
  const shelterBacks = new THREE.InstancedMesh(new THREE.BoxGeometry(4.8, 2.7, 0.14), awningMat, shelterCoords.length);
  const shelterAds = new THREE.InstancedMesh(new THREE.BoxGeometry(1.15, 1.9, 0.22), shelterAdMat, shelterCoords.length);
  for (let i = 0; i < shelterCoords.length; i++) {
    const sh = shelterCoords[i];
    dummy.rotation.set(0, sh.rotY, 0);
    dummy.scale.set(1, 1, 1);
    dummy.position.set(sh.x, 2.95, sh.z);
    dummy.updateMatrix();
    shelterRoofs.setMatrixAt(i, dummy.matrix);
    dummy.position.set(sh.x, 1.5, sh.z);
    dummy.updateMatrix();
    shelterBacks.setMatrixAt(i, dummy.matrix);
    dummy.position.set(sh.x + (sh.rotY > 0 ? -0.4 : 0.4), 1.55, sh.z);
    dummy.updateMatrix();
    shelterAds.setMatrixAt(i, dummy.matrix);
  }
  shelterRoofs.instanceMatrix.needsUpdate = true;
  shelterBacks.instanceMatrix.needsUpdate = true;
  shelterAds.instanceMatrix.needsUpdate = true;
  group.add(shelterRoofs, shelterBacks, shelterAds);

  // Street benches, cylindrical litter bins, and red cast-iron fire hydrants near corners
  const benchGeo = new THREE.BoxGeometry(1.9, 0.14, 0.56);
  const benchLegGeo = new THREE.BoxGeometry(0.14, 0.45, 0.52);
  const benchMat = new THREE.MeshStandardMaterial({ color: 0x4b3b2c, roughness: 0.76, metalness: 0.08 });
  const binGeo = new THREE.CylinderGeometry(0.28, 0.24, 0.92, 10);
  const binMat = new THREE.MeshStandardMaterial({ color: 0x2b3440, roughness: 0.45, metalness: 0.78 });
  const hydrantGeo = new THREE.CylinderGeometry(0.16, 0.2, 0.85, 8);
  const hydrantCapGeo = new THREE.SphereGeometry(0.18, 8, 6);
  const hydrantMat = new THREE.MeshStandardMaterial({ color: 0xb91c1c, roughness: 0.38, metalness: 0.25 });
  disposables.push(benchGeo, benchLegGeo, benchMat, binGeo, binMat, hydrantGeo, hydrantCapGeo, hydrantMat);

  const benches = new THREE.InstancedMesh(benchGeo, benchMat, shelterCoords.length);
  const benchBacks = new THREE.InstancedMesh(new THREE.BoxGeometry(1.9, 0.44, 0.08), benchMat, shelterCoords.length);
  const bins = new THREE.InstancedMesh(binGeo, binMat, shelterCoords.length);
  for (let i = 0; i < shelterCoords.length; i++) {
    const sh = shelterCoords[i];
    const sideOff = sh.rotY > 0 ? 1 : -1;
    dummy.rotation.set(0, sh.rotY, 0);
    dummy.scale.set(1, 1, 1);
    dummy.position.set(sh.x + sideOff * 0.2, 0.68, sh.z + 4.0);
    dummy.updateMatrix();
    benches.setMatrixAt(i, dummy.matrix);
    dummy.position.set(sh.x - sideOff * 0.05, 0.96, sh.z + 4.0);
    dummy.updateMatrix();
    benchBacks.setMatrixAt(i, dummy.matrix);
    dummy.rotation.set(0, 0, 0);
    dummy.position.set(sh.x + sideOff * 0.15, 0.72, sh.z - 4.0);
    dummy.updateMatrix();
    bins.setMatrixAt(i, dummy.matrix);
  }
  for (const im of [benches, benchBacks, bins]) {
    im.instanceMatrix.needsUpdate = true;
    group.add(im);
  }

  const hydrantCoords: [number, number][] = [];
  for (const ix of ROAD_GRID_LINES) {
    for (const iz of ROAD_GRID_LINES) {
      if (Math.abs(ix) === 480 || Math.abs(iz) === 480) continue;
      hydrantCoords.push([ix + ROAD_WIDTH * 0.5 + 2.1, iz + ROAD_WIDTH * 0.5 + 5.6]);
      hydrantCoords.push([ix - ROAD_WIDTH * 0.5 - 2.1, iz - ROAD_WIDTH * 0.5 - 5.6]);
    }
  }
  const hydrants = new THREE.InstancedMesh(hydrantGeo, hydrantMat, hydrantCoords.length);
  const hydrantCaps = new THREE.InstancedMesh(hydrantCapGeo, hydrantMat, hydrantCoords.length);
  for (let i = 0; i < hydrantCoords.length; i++) {
    const [hx, hz] = hydrantCoords[i];
    dummy.rotation.set(0, 0, 0);
    dummy.scale.set(1, 1, 1);
    dummy.position.set(hx, 0.68, hz);
    dummy.updateMatrix();
    hydrants.setMatrixAt(i, dummy.matrix);
    dummy.position.set(hx, 1.12, hz);
    dummy.updateMatrix();
    hydrantCaps.setMatrixAt(i, dummy.matrix);
  }
  hydrants.instanceMatrix.needsUpdate = true;
  hydrantCaps.instanceMatrix.needsUpdate = true;
  group.add(hydrants, hydrantCaps);

  // 5. Crisp High-Resolution Highway Gantries & LED Billboards (zero clipped letters)
  const billboardDefs = [
    { x: 0, y: 15, z: -140, rotY: 0, w: 32, h: 10.6, t: 'VESPER CITY', s: 'NIGHTLINE UNDERGROUND', c: '#22d3ee' },
    { x: 0, y: 16, z: -360, rotY: 0, w: 34, h: 11.2, t: 'DOWNTOWN LOOP', s: 'SPRINT & CIRCUIT SERIES', c: '#f59e0b' },
    { x: 0, y: 14, z: 130, rotY: Math.PI, w: 32, h: 10.4, t: 'NEON QUARTER', s: 'DRIFT DIVISION LIVE', c: '#e879f9' },
    { x: -340, y: 14, z: 0, rotY: -Math.PI / 2, w: 30, h: 10, t: 'IRON HARBOR', s: 'RESTRICTED LOCKUP ZONE', c: '#f59e0b' },
    { x: 480, y: 15, z: -120, rotY: 0, w: 30, h: 10, t: 'MERIDIAN COAST', s: 'HIGH-SPEED TRAP AHEAD', c: '#38bdf8' },
    { x: 240, y: 14, z: 480, rotY: Math.PI / 2, w: 28, h: 9.5, t: 'AIRPORT STRIP', s: 'QUARTER MILE DRAG', c: '#34d399' },
  ];
  const gantryMat = new THREE.MeshStandardMaterial({ color: 0x1e293b, roughness: 0.42, metalness: 0.85 });

  for (const bb of billboardDefs) {
    const tex = createBillboardTexture(bb.t, bb.s, bb.c);
    disposables.push(tex);
    const boardGroup = new THREE.Group();
    boardGroup.position.set(bb.x, bb.y, bb.z);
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
      const leg = new THREE.Mesh(new THREE.BoxGeometry(0.95, bb.y + bb.h * 0.5, 0.95), gantryMat);
      leg.position.set(px, (bb.y + bb.h * 0.5) * 0.5, pz);
      group.add(leg);
    }
  }

  // 6. Shipping Containers + Gantry Cranes in Iron Harbor
  const containerGeo = new THREE.BoxGeometry(12, 4.2, 4.4);
  const containerMat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.68, metalness: 0.32 });
  const containerColors = ['#b45309', '#0369a1', '#be123c', '#047857', '#334155'];
  const cCount = 36;
  const containers = new THREE.InstancedMesh(containerGeo, containerMat, cCount);
  for (let i = 0; i < cCount; i++) {
    const cx = -600 + (i % 6) * 18;
    const cz = 180 + Math.floor(i / 6) * 12;
    const stacked = (i % 3 === 0 ? 4.2 : 0) + 2.1;
    dummy.position.set(cx, stacked, cz);
    dummy.rotation.set(0, 0, 0);
    dummy.scale.set(1, 1, 1);
    dummy.updateMatrix();
    containers.setMatrixAt(i, dummy.matrix);
    tmpColor.set(containerColors[i % containerColors.length]);
    containers.setColorAt(i, tmpColor);
    if (stacked < 4) {
      colliders.push({
        minX: cx - 6,
        maxX: cx + 6,
        minZ: cz - 2.2,
        maxZ: cz + 2.2,
        height: 4.2,
      });
    }
  }
  containers.instanceMatrix.needsUpdate = true;
  if (containers.instanceColor) containers.instanceColor.needsUpdate = true;
  group.add(containers);

  // Organic branching boulevard trees with furrowed bark, alpha-cutout botanical leaf cluster cards & soil pits
  const barkTex = createBarkTexture();
  const leafTex = createLeafClusterTexture();
  disposables.push(barkTex, leafTex);
  const trunkGeo = new THREE.CylinderGeometry(0.16, 0.3, 5.4, 8);
  const branchGeo = new THREE.CylinderGeometry(0.06, 0.14, 2.5, 6);
  const trunkMat = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    map: barkTex,
    roughness: 0.94,
    metalness: 0.02,
  });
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
  disposables.push(trunkGeo, branchGeo, trunkMat, leafCardGeo, canopyMat, soilPitGeo, soilPitMat);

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
    const scale = 0.88 + rand() * 0.4;
    dummy.position.set(tx, 0.25, tz);
    dummy.scale.set(1, 1, 1);
    dummy.rotation.set(0, 0, 0);
    dummy.updateMatrix();
    soilPits.setMatrixAt(i, dummy.matrix);

    dummy.position.set(tx, 2.7 * scale, tz);
    dummy.scale.set(scale, scale, scale);
    dummy.rotation.set((rand() - 0.5) * 0.06, rand() * Math.PI * 2, (rand() - 0.5) * 0.06);
    dummy.updateMatrix();
    trunks.setMatrixAt(i, dummy.matrix);

    for (let b = 0; b < 3; b++) {
      const ba = (b / 3) * Math.PI * 2 + rand() * 0.5;
      dummy.position.set(tx + Math.cos(ba) * 0.72 * scale, 5.2 * scale, tz + Math.sin(ba) * 0.72 * scale);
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
      dummy.position.set(tx + Math.cos(ang) * rad * scale, cy * scale, tz + Math.sin(ang) * rad * scale);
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

  // 7. Airport Runway Edge & Centerline Lights
  const rLightGeo = new THREE.SphereGeometry(0.4, 8, 8);
  const rLightMat = new THREE.MeshBasicMaterial({ color: 0x34d399 });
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

  // 8. Subtle Discoverable Event Trigger Rings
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

    mg.position.set(ev.startPos.x, 0, ev.startPos.z);
    group.add(mg);
    eventMarkers.set(ev.id, mg);
  }

  // 9. Intersection Traffic Signal Gantries with Glowing Green/Amber/Red Lenses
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
  const sigPoles = new THREE.InstancedMesh(sigPoleGeo, sigPoleMat, sigPositions.length);
  const sigArms = new THREE.InstancedMesh(sigArmGeo, sigPoleMat, sigPositions.length);
  const sigBoxes = new THREE.InstancedMesh(sigBoxGeo, sigPoleMat, sigPositions.length);
  const sigLampsG = new THREE.InstancedMesh(sigLampGeo, sigGreenMat, sigPositions.length);
  const sigLampsR = new THREE.InstancedMesh(sigLampGeo, sigRedMat, sigPositions.length);
  for (let i = 0; i < sigPositions.length; i++) {
    const [sx, sz, green] = sigPositions[i];
    dummy.rotation.set(0, 0, 0);
    dummy.scale.set(1, 1, 1);
    dummy.position.set(sx, 3.4, sz);
    dummy.updateMatrix();
    sigPoles.setMatrixAt(i, dummy.matrix);
    dummy.position.set(sx - 2.6, 6.5, sz);
    dummy.updateMatrix();
    sigArms.setMatrixAt(i, dummy.matrix);
    dummy.position.set(sx - 4.4, 6.1, sz);
    dummy.updateMatrix();
    sigBoxes.setMatrixAt(i, dummy.matrix);
    dummy.position.set(sx - 4.4, green ? 5.82 : 6.38, sz + 0.18);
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

  // 10. Distant Layered Metropolitan Skyline Silhouette Ring + Illuminated Bay Suspension Bridge
  const skyTowerCount = 72;
  const skyTowerMat = new THREE.MeshStandardMaterial({
    color: 0x162238,
    map: facadeSets.downtown.map,
    emissive: new THREE.Color(0xffffff),
    emissiveMap: facadeSets.downtown.emissiveMap,
    emissiveIntensity: 0.42,
    roughness: 0.72,
    metalness: 0.3,
    envMapIntensity: 0.25,
  });
  disposables.push(skyTowerMat);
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

  // Illuminated Meridian Bay Suspension Bridge Landmark (east side over bay water)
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
  disposables.push(bridgeSteelMat, bridgeDeckLightMat, bridgeBeaconMat, bridgeCableMat);

  const deckGeo = new THREE.BoxGeometry(26, 4.2, 1080);
  const deckMesh = new THREE.Mesh(deckGeo, bridgeSteelMat);
  deckMesh.position.y = 32;
  bridgeGroup.add(deckMesh);

  const deckGlowGeo = new THREE.BoxGeometry(27.2, 0.8, 1076);
  const deckGlow = new THREE.Mesh(deckGlowGeo, bridgeDeckLightMat);
  deckGlow.position.y = 33.4;
  bridgeGroup.add(deckGlow);
  disposables.push(deckGeo, deckGlowGeo);

  const pylonHeight = 138;
  const pylonZ = [-260, 260];
  const pylonLegGeo = new THREE.BoxGeometry(5.5, pylonHeight, 6.2);
  const crossBeamGeo = new THREE.BoxGeometry(30, 4.4, 5.2);
  const bridgeBeaconGeo = new THREE.SphereGeometry(2.1, 8, 8);
  disposables.push(pylonLegGeo, crossBeamGeo, bridgeBeaconGeo);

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

  // Main catenary suspension cables & vertical hanger cables
  const hangerGeo = new THREE.BoxGeometry(0.45, 1, 0.45);
  disposables.push(hangerGeo);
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

  // 11. Articulated Animated Walking Pedestrians on City Sidewalks (makes Vesper City feel alive!)
  interface PedestrianState {
    x: number;
    z: number;
    axis: 'x' | 'z';
    dir: 1 | -1;
    speed: number;
    phase: number;
    minBound: number;
    maxBound: number;
  }
  const peds: PedestrianState[] = [];
  for (const line of [-240, 0, 240]) {
    // North-South boulevards
    for (let z = -430; z <= 430; z += 34) {
      if (ROAD_GRID_LINES.some((cross) => Math.abs(z - cross) < 19)) continue;
      for (const side of [-1, 1]) {
        if (rand() > 0.68) continue;
        const laneX = line + side * (ROAD_WIDTH * 0.5 + 3.0 + rand() * 1.4);
        peds.push({
          x: laneX,
          z: z + (rand() - 0.5) * 12,
          axis: 'z',
          dir: rand() > 0.5 ? 1 : -1,
          speed: 1.35 + rand() * 0.65,
          phase: rand() * Math.PI * 2,
          minBound: -440,
          maxBound: 440,
        });
      }
    }
    // East-West cross avenues
    for (let x = -430; x <= 430; x += 48) {
      if (ROAD_GRID_LINES.some((cross) => Math.abs(x - cross) < 19)) continue;
      for (const side of [-1, 1]) {
        if (rand() > 0.55) continue;
        const laneZ = line + side * (ROAD_WIDTH * 0.5 + 3.0 + rand() * 1.4);
        peds.push({
          x: x + (rand() - 0.5) * 14,
          z: laneZ,
          axis: 'x',
          dir: rand() > 0.5 ? 1 : -1,
          speed: 1.3 + rand() * 0.7,
          phase: rand() * Math.PI * 2,
          minBound: -440,
          maxBound: 440,
        });
      }
    }
  }
  const pedCount = peds.length;
  const pedShadowTex = createContactShadowTexture();
  const pedHeadGeo = new THREE.SphereGeometry(0.135, 10, 10);
  const pedHairGeo = new THREE.SphereGeometry(0.145, 10, 6, 0, Math.PI * 2, 0, Math.PI * 0.56);
  const pedTorsoGeo = new THREE.CapsuleGeometry(0.155, 0.34, 4, 8);
  const pedLegGeo = new THREE.CapsuleGeometry(0.068, 0.54, 4, 8);
  const pedArmGeo = new THREE.CapsuleGeometry(0.052, 0.38, 4, 8);
  const pedShadowGeo = new THREE.PlaneGeometry(0.95, 0.95);
  const pedSkinMat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.72 });
  const pedHairMat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.85 });
  const pedShirtMat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.8 });
  const pedPantsMat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.88 });
  const pedShadowMat = new THREE.MeshBasicMaterial({
    map: pedShadowTex,
    transparent: true,
    opacity: 0.55,
    depthWrite: false,
  });
  disposables.push(
    pedShadowTex,
    pedHeadGeo,
    pedHairGeo,
    pedTorsoGeo,
    pedLegGeo,
    pedArmGeo,
    pedShadowGeo,
    pedSkinMat,
    pedHairMat,
    pedShirtMat,
    pedPantsMat,
    pedShadowMat,
  );

  const pedHeads = new THREE.InstancedMesh(pedHeadGeo, pedSkinMat, pedCount);
  const pedHair = new THREE.InstancedMesh(pedHairGeo, pedHairMat, pedCount);
  const pedTorsos = new THREE.InstancedMesh(pedTorsoGeo, pedShirtMat, pedCount);
  const pedLegsL = new THREE.InstancedMesh(pedLegGeo, pedPantsMat, pedCount);
  const pedLegsR = new THREE.InstancedMesh(pedLegGeo, pedPantsMat, pedCount);
  const pedArmsL = new THREE.InstancedMesh(pedArmGeo, pedShirtMat, pedCount);
  const pedArmsR = new THREE.InstancedMesh(pedArmGeo, pedShirtMat, pedCount);
  const pedShadows = new THREE.InstancedMesh(pedShadowGeo, pedShadowMat, pedCount);

  const skinPalette = [0xf2c9a5, 0xe0ac82, 0xc68652, 0x8d5524, 0xf6d5b8, 0xa86b3c];
  const hairPalette = [0x1c1917, 0x3b2a1e, 0x6b4f35, 0x926b3f, 0x262626, 0x52525b];
  const shirtPalette = [0xb91c1c, 0x0369a1, 0xf1f5f9, 0x047857, 0xd97706, 0x4338ca, 0x334155, 0x1e293b, 0xcbd5e1];
  const pantsPalette = [0x1e293b, 0x334155, 0x3b4d63, 0x475569, 0x262626, 0x5c5346];
  for (let i = 0; i < pedCount; i++) {
    tmpColor.setHex(skinPalette[i % skinPalette.length]);
    pedHeads.setColorAt(i, tmpColor);
    tmpColor.setHex(hairPalette[(i * 7) % hairPalette.length]);
    pedHair.setColorAt(i, tmpColor);
    tmpColor.setHex(shirtPalette[(i * 3) % shirtPalette.length]);
    pedTorsos.setColorAt(i, tmpColor);
    pedArmsL.setColorAt(i, tmpColor);
    pedArmsR.setColorAt(i, tmpColor);
    tmpColor.setHex(pantsPalette[(i * 5) % pantsPalette.length]);
    pedLegsL.setColorAt(i, tmpColor);
    pedLegsR.setColorAt(i, tmpColor);
  }
  for (const im of [pedHeads, pedHair, pedTorsos, pedLegsL, pedLegsR, pedArmsL, pedArmsR, pedShadows]) {
    if (im.instanceColor) im.instanceColor.needsUpdate = true;
    im.frustumCulled = false;
    group.add(im);
  }

  const pedDummy = new THREE.Object3D();
  const PED_ACTIVE_RADIUS_SQ = 175 * 175;
  const updatePedestrians = (dt: number, elapsed: number, camX?: number, camZ?: number) => {
    const cull = typeof camX === 'number' && typeof camZ === 'number';
    let anyUpdated = false;
    for (let i = 0; i < pedCount; i++) {
      const p = peds[i];
      if (dt > 0) {
        if (p.axis === 'z') {
          p.z += p.dir * p.speed * dt;
          if (p.z > p.maxBound) p.dir = -1;
          else if (p.z < p.minBound) p.dir = 1;
        } else {
          p.x += p.dir * p.speed * dt;
          if (p.x > p.maxBound) p.dir = -1;
          else if (p.x < p.minBound) p.dir = 1;
        }
      }
      if (cull) {
        const dx = p.x - camX;
        const dz = p.z - camZ;
        if (dx * dx + dz * dz > PED_ACTIVE_RADIUS_SQ) continue;
      }
      anyUpdated = true;
      const stride = Math.sin(elapsed * 5.2 + p.phase) * 0.42;
      const bob = Math.abs(Math.sin(elapsed * 5.2 + p.phase)) * 0.035;
      const yaw = p.axis === 'z' ? (p.dir === 1 ? 0 : Math.PI) : p.dir === 1 ? Math.PI / 2 : -Math.PI / 2;
      const rx = Math.cos(yaw);
      const rz = -Math.sin(yaw);

      const baseY = 0.26;
      pedDummy.scale.set(1, 1, 1);

      pedDummy.position.set(p.x, baseY + 0.015, p.z);
      pedDummy.rotation.set(-Math.PI / 2, 0, 0);
      pedDummy.updateMatrix();
      pedShadows.setMatrixAt(i, pedDummy.matrix);

      pedDummy.position.set(p.x, baseY + 1.56 + bob, p.z);
      pedDummy.rotation.set(0, yaw, 0);
      pedDummy.updateMatrix();
      pedHeads.setMatrixAt(i, pedDummy.matrix);

      pedDummy.position.set(p.x, baseY + 1.59 + bob, p.z);
      pedDummy.updateMatrix();
      pedHair.setMatrixAt(i, pedDummy.matrix);

      pedDummy.position.set(p.x, baseY + 1.12 + bob, p.z);
      pedDummy.scale.set(1.22, 1.0, 0.85);
      pedDummy.updateMatrix();
      pedTorsos.setMatrixAt(i, pedDummy.matrix);
      pedDummy.scale.set(1, 1, 1);

      pedDummy.position.set(p.x - rx * 0.095, baseY + 0.43, p.z - rz * 0.095);
      pedDummy.rotation.set(stride, yaw, 0);
      pedDummy.updateMatrix();
      pedLegsL.setMatrixAt(i, pedDummy.matrix);

      pedDummy.position.set(p.x + rx * 0.095, baseY + 0.43, p.z + rz * 0.095);
      pedDummy.rotation.set(-stride, yaw, 0);
      pedDummy.updateMatrix();
      pedLegsR.setMatrixAt(i, pedDummy.matrix);

      pedDummy.position.set(p.x - rx * 0.245, baseY + 1.09 + bob, p.z - rz * 0.245);
      pedDummy.rotation.set(-stride * 0.78, yaw, 0);
      pedDummy.updateMatrix();
      pedArmsL.setMatrixAt(i, pedDummy.matrix);

      pedDummy.position.set(p.x + rx * 0.245, baseY + 1.09 + bob, p.z + rz * 0.245);
      pedDummy.rotation.set(stride * 0.78, yaw, 0);
      pedDummy.updateMatrix();
      pedArmsR.setMatrixAt(i, pedDummy.matrix);
    }
    if (anyUpdated) {
      for (const im of [pedHeads, pedHair, pedTorsos, pedLegsL, pedLegsR, pedArmsL, pedArmsR, pedShadows]) {
        im.instanceMatrix.needsUpdate = true;
      }
    }
  };
  updatePedestrians(0, 0);

  let lastSigPhase = -1;
  const updateTrafficSignals = (elapsed: number) => {
    const cycle = elapsed % 16;
    const phase = cycle < 6 ? 0 : cycle < 8 ? 1 : cycle < 14 ? 2 : 3;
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

  // Dynamic Day / Sunset / Night switcher (no needsUpdate flips -> zero shader recompile hitches!)
  const swapTowerMaps = (toDay: boolean) => {
    for (const k of ['downtown', 'neon', 'coast', 'harbor'] as const) {
      const m = matMap[k];
      const set = toDay ? dayFacadeSets[k] : facadeSets[k];
      m.map = set.map;
      m.roughnessMap = set.roughnessMap;
      m.bumpMap = set.bumpMap;
      // Keep emissiveMap bound permanently so switching Day/Night never recompiles shaders
      m.emissiveMap = facadeSets[k].emissiveMap;
    }
    skyTowerMat.map = toDay ? dayFacadeSets.downtown.map : facadeSets.downtown.map;
    skyTowerMat.emissiveMap = facadeSets.downtown.emissiveMap;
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
      if (ring && ring.material instanceof THREE.MeshBasicMaterial) {
        ring.material.opacity = isDay ? 0.34 : 0.72;
      }
      if (beam) beam.visible = !isDay;
    }

    if (isDay) {
      sky.uniforms.uTop.value.setHex(0x2878de);
      sky.uniforms.uMid.value.setHex(0x74b9f6);
      sky.uniforms.uHorizon.value.setHex(0xe5f0fa);
      sky.uniforms.uGlow.value.setHex(0xfff4d6);
      sky.uniforms.uSunColor.value.setHex(0xfff8de);
      sky.uniforms.uSunDir.value.set(0.46, 0.56, -0.68).normalize();
      sky.uniforms.uDayMix.value = 1.0;

      groundMat.color.setHex(0x727d86);
      waterMat.color.setHex(0x0c6aa3);
      waterMat.roughness = 0.2;
      seawallMat.color.setHex(0xa8b2be);
      sidewalkMat.color.setHex(0xbec3c7);
      curbMat.color.setHex(0x767e88);
      nsRoadMat.color.setHex(0x7b8390);
      ewRoadMat.color.setHex(0x7b8390);
      nsRoadMat.roughness = 0.96;
      ewRoadMat.roughness = 0.96;
      nsRoadMat.envMapIntensity = 0.08;
      ewRoadMat.envMapIntensity = 0.08;
      interMat.color.setHex(0x424954);
      interMat.roughness = 0.96;
      interMat.envMapIntensity = 0.08;
      canopyMat.color.setHex(0xcbe8bf);
      trunkMat.color.setHex(0xd4c3b2);
      finMat.color.setHex(0xb3becb);
      corniceMat.color.setHex(0xc8d0da);
      roofHvacMat.color.setHex(0x9ca6b2);
      awningMat.color.setHex(0x3a4654);
      bridgeSteelMat.color.setHex(0xa2afc0);
      bridgeDeckLightMat.color.setHex(0xdbe4ef);
      shelterAdMat.color.setHex(0xd8e0e8);
      bulbMat.color.setHex(0xd1dae4);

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
      skyTowerMat.color.setHex(0xc9d7e6);
      skyTowerMat.emissiveIntensity = 0.0;
      retailMatWarm.emissiveIntensity = 0.0;
      retailMatCool.emissiveIntensity = 0.0;
      halos.visible = false;
      shaftsA.visible = false;
      shaftsB.visible = false;
      pools.visible = false;
    } else if (isSunset) {
      sky.uniforms.uTop.value.setHex(0x2d356b);
      sky.uniforms.uMid.value.setHex(0xa85772);
      sky.uniforms.uHorizon.value.setHex(0xf9b476);
      sky.uniforms.uGlow.value.setHex(0xf97316);
      sky.uniforms.uSunColor.value.setHex(0xffd28a);
      sky.uniforms.uSunDir.value.set(-0.55, 0.16, -0.82).normalize();
      sky.uniforms.uDayMix.value = 0.55;

      groundMat.color.setHex(0x2b2d3c);
      waterMat.color.setHex(0x1f365c);
      waterMat.roughness = 0.18;
      seawallMat.color.setHex(0x646b7d);
      sidewalkMat.color.setHex(0x9ca3af);
      curbMat.color.setHex(0x6b7280);
      nsRoadMat.color.setHex(0x6b7280);
      ewRoadMat.color.setHex(0x6b7280);
      nsRoadMat.roughness = 0.78;
      ewRoadMat.roughness = 0.78;
      nsRoadMat.envMapIntensity = 0.25;
      ewRoadMat.envMapIntensity = 0.25;
      interMat.color.setHex(0x262933);
      canopyMat.color.setHex(0x889e78);
      trunkMat.color.setHex(0x998070);
      finMat.color.setHex(0x4a5568);
      corniceMat.color.setHex(0x64748b);
      roofHvacMat.color.setHex(0x475569);
      awningMat.color.setHex(0x1f2937);
      bridgeSteelMat.color.setHex(0x475569);
      bridgeDeckLightMat.color.setHex(0xffd199);
      shelterAdMat.color.setHex(0xfde68a);
      bulbMat.color.setHex(0xffffff);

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
      skyTowerMat.color.setHex(0x4a5578);
      skyTowerMat.emissiveIntensity = 0.35;
      retailMatWarm.emissiveIntensity = 0.65;
      retailMatCool.emissiveIntensity = 0.55;
      halos.visible = true;
      shaftsA.visible = true;
      shaftsB.visible = true;
      pools.visible = true;
    } else {
      sky.uniforms.uTop.value.setHex(0x02050f);
      sky.uniforms.uMid.value.setHex(0x09132a);
      sky.uniforms.uHorizon.value.setHex(0x162444);
      sky.uniforms.uGlow.value.setHex(0x2d1f47);
      sky.uniforms.uSunColor.value.setHex(0x93c5fd);
      sky.uniforms.uSunDir.value.set(0.4, 0.45, -0.8).normalize();
      sky.uniforms.uDayMix.value = 0.0;

      groundMat.color.setHex(0x060912);
      waterMat.color.setHex(0x030c18);
      waterMat.roughness = 0.14;
      seawallMat.color.setHex(0x161d29);
      sidewalkMat.color.setHex(0xffffff);
      curbMat.color.setHex(0x333c4a);
      nsRoadMat.color.setHex(0xbec3cc);
      ewRoadMat.color.setHex(0xbec3cc);
      nsRoadMat.roughness = 0.8;
      ewRoadMat.roughness = 0.8;
      nsRoadMat.envMapIntensity = 0.24;
      ewRoadMat.envMapIntensity = 0.24;
      interMat.color.setHex(0x0e1116);
      canopyMat.color.setHex(0x4a6948);
      trunkMat.color.setHex(0x635042);
      finMat.color.setHex(0x263142);
      corniceMat.color.setHex(0x2d3748);
      roofHvacMat.color.setHex(0x1e2633);
      awningMat.color.setHex(0x1f2937);
      bridgeSteelMat.color.setHex(0x222c3c);
      bridgeDeckLightMat.color.setHex(0xffd199);
      shelterAdMat.color.setHex(0xfde68a);
      bulbMat.color.setHex(0xffffff);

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
      skyTowerMat.color.setHex(0x162238);
      skyTowerMat.emissiveIntensity = 0.42;
      retailMatWarm.emissiveIntensity = 1.05;
      retailMatCool.emissiveIntensity = 1.0;
      halos.visible = true;
      shaftsA.visible = true;
      shaftsB.visible = true;
      pools.visible = true;
    }
  };
  applyTimeOfDay('day');

  return {
    group,
    colliders,
    eventMarkers,
    animatedBillboards,
    waterMesh,
    skyMesh: sky.mesh,
    beaconLights,
    applyTimeOfDay,
    updatePedestrians,
    updateTrafficSignals,
    dispose: () => {
      for (const d of disposables) d.dispose();
    },
  };
}
