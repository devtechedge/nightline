import * as THREE from 'three';
import {
  getCityBlocks,
  ROAD_GRID_LINES,
  ROAD_WIDTH,
  WORLD_HALF_SIZE,
} from '@/lib/data/districts';
import {
  createAsphaltTextures,
  createBillboardTexture,
  createBuildingFacadeTextures,
  createSidewalkTexture,
  createUnderglowTexture,
} from '@/lib/game/textures';
import { ColliderAABB } from '@/lib/game/physics';
import { RACE_EVENTS } from '@/lib/data/events';

export interface CityBuildResult {
  group: THREE.Group;
  colliders: ColliderAABB[];
  eventMarkers: Map<string, THREE.Group>;
  animatedBillboards: THREE.Mesh[];
  waterMesh: THREE.Mesh;
  skyMesh: THREE.Mesh;
  beaconLights: THREE.Mesh[];
  dispose: () => void;
}

function createSeededRandom(seed: number): () => number {
  let s = seed >>> 0;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

function buildSkyDome(): { mesh: THREE.Mesh; dispose: () => void } {
  const geo = new THREE.SphereGeometry(1750, 32, 20);
  const mat = new THREE.ShaderMaterial({
    side: THREE.BackSide,
    depthWrite: false,
    uniforms: {
      uTop: { value: new THREE.Color(0x02050f) },
      uMid: { value: new THREE.Color(0x09132a) },
      uHorizon: { value: new THREE.Color(0x162444) },
      uGlow: { value: new THREE.Color(0x2d1f47) },
    },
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
      varying vec3 vWorldDir;

      float hash(vec2 p) {
        return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453123);
      }

      void main() {
        float h = clamp(vWorldDir.y, 0.0, 1.0);
        vec3 col = mix(uHorizon, uMid, smoothstep(0.0, 0.24, h));
        col = mix(col, uTop, smoothstep(0.22, 0.78, h));

        // Subtle urban magenta/cyan horizon haze bands from city light pollution
        float az = atan(vWorldDir.z, vWorldDir.x);
        float glowBand = exp(-h * 11.0) * (0.45 + 0.55 * sin(az * 2.0 + 0.8));
        col += uGlow * glowBand * 0.42;

        // Crisp subtle high-altitude stars
        if (h > 0.14) {
          vec2 uv = floor(vWorldDir.xz / (h + 0.25) * 190.0);
          float s = hash(uv);
          if (s > 0.9965) {
            col += vec3(0.75, 0.85, 1.0) * smoothstep(0.14, 0.42, h) * 0.65;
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
  disposables.push(sidewalkTex);
  const sidewalkMat = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    map: sidewalkTex,
    roughness: 0.72,
    metalness: 0.14,
    envMapIntensity: 0.45,
  });

  const facadeSets = {
    downtown: createBuildingFacadeTextures('#0b1220', '#22d3ee', 11),
    neon: createBuildingFacadeTextures('#100c1e', '#e879f9', 23),
    coast: createBuildingFacadeTextures('#0b1828', '#38bdf8', 37),
    harbor: createBuildingFacadeTextures('#14161e', '#f59e0b', 53),
  };
  for (const s of Object.values(facadeSets)) {
    disposables.push(s.map, s.emissiveMap, s.roughnessMap);
  }

  const makeTowerMat = (set: (typeof facadeSets)['downtown'], emiInt: number) =>
    new THREE.MeshStandardMaterial({
      color: 0xffffff,
      map: set.map,
      emissive: 0xffffff,
      emissiveMap: set.emissiveMap,
      emissiveIntensity: emiInt,
      roughnessMap: set.roughnessMap,
      roughness: 0.85,
      metalness: 0.65,
      envMapIntensity: 1.05,
    });

  const matMap: Record<string, THREE.MeshStandardMaterial> = {
    downtown: makeTowerMat(facadeSets.downtown, 1.35),
    neon: makeTowerMat(facadeSets.neon, 1.5),
    coast: makeTowerMat(facadeSets.coast, 1.25),
    harbor: makeTowerMat(facadeSets.harbor, 0.95),
    mountain: new THREE.MeshStandardMaterial({ color: 0x161b26, roughness: 0.88, metalness: 0.12 }),
  };

  const boxGeo = new THREE.BoxGeometry(1, 1, 1);
  const podiumMat = new THREE.MeshStandardMaterial({ color: 0x111722, roughness: 0.55, metalness: 0.45 });
  const roofHvacMat = new THREE.MeshStandardMaterial({ color: 0x1e2633, roughness: 0.72, metalness: 0.4 });
  const storefrontMat = new THREE.MeshBasicMaterial({ color: 0xffffff });
  const beaconMat = new THREE.MeshBasicMaterial({ color: 0xf43f5e });
  const spireMat = new THREE.MeshStandardMaterial({ color: 0x475569, roughness: 0.35, metalness: 0.85 });

  const transformsByMat: Record<string, { pos: THREE.Vector3; scale: THREE.Vector3 }[]> = {
    downtown: [],
    neon: [],
    coast: [],
    harbor: [],
    mountain: [],
  };
  const podiums: { pos: THREE.Vector3; scale: THREE.Vector3 }[] = [];
  const storefrontBands: { x: number; y: number; z: number; sx: number; sz: number; color: string }[] = [];
  const crownStrips: { x: number; y: number; z: number; sx: number; sz: number; color: string }[] = [];
  const hvacUnits: { pos: THREE.Vector3; scale: THREE.Vector3 }[] = [];
  const verticalBlades: { x: number; y: number; z: number; h: number; color: string }[] = [];
  const spireCoords: { x: number; y: number; z: number; h: number }[] = [];
  const sidewalkBlocks: { x: number; z: number; w: number; d: number }[] = [];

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
    const count = isAirportStrip ? 2 : Math.max(2, Math.floor(4.5 * d.density));

    for (let i = 0; i < count; i++) {
      const subW = Math.max(22, Math.min(64, block.width * (0.28 + rand() * 0.25)));
      const subD = Math.max(22, Math.min(64, block.depth * (0.28 + rand() * 0.25)));
      const marginX = Math.max(0, block.width * 0.5 - subW * 0.5 - 8);
      const marginZ = Math.max(0, block.depth * 0.5 - subD * 0.5 - 8);
      const bx = block.cx + (rand() * 2 - 1) * marginX;
      const bz = block.cz + (rand() * 2 - 1) * marginZ;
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

      // Main curtain-wall shaft
      transformsByMat[bucket].push({
        pos: new THREE.Vector3(bx, bh * 0.5, bz),
        scale: new THREE.Vector3(subW, bh, subD),
      });

      // Architectural ground podium + subtle glowing storefront band
      const podH = Math.min(9, bh * 0.16);
      podiums.push({
        pos: new THREE.Vector3(bx, podH * 0.5, bz),
        scale: new THREE.Vector3(subW + 3.2, podH, subD + 3.2),
      });
      storefrontBands.push({
        x: bx,
        y: podH * 0.62,
        z: bz,
        sx: subW + 3.45,
        sz: subD + 3.45,
        color: i % 2 === 0 ? d.accentColor : '#fde68a',
      });

      // Stepped architectural crown setback for tall towers
      if (bh > 42) {
        const crownH = bh * 0.22;
        transformsByMat[bucket].push({
          pos: new THREE.Vector3(bx, bh + crownH * 0.5, bz),
          scale: new THREE.Vector3(subW * 0.68, crownH, subD * 0.68),
        });
        crownStrips.push({
          x: bx,
          y: bh + crownH + 0.35,
          z: bz,
          sx: subW * 0.72,
          sz: subD * 0.72,
          color: d.accentColor,
        });
        // Rooftop HVAC mechanical penthouse
        hvacUnits.push({
          pos: new THREE.Vector3(bx, bh + crownH + 1.8, bz),
          scale: new THREE.Vector3(subW * 0.3, 3.2, subD * 0.3),
        });
        if (bh > 75 && rand() > 0.35) {
          spireCoords.push({ x: bx, y: bh + crownH + 3.2, z: bz, h: 18 + rand() * 24 });
        }
      } else {
        crownStrips.push({
          x: bx,
          y: bh + 0.35,
          z: bz,
          sx: subW * 0.94,
          sz: subD * 0.94,
          color: d.accentColor,
        });
        hvacUnits.push({
          pos: new THREE.Vector3(bx + (rand() - 0.5) * subW * 0.3, bh + 1.4, bz),
          scale: new THREE.Vector3(5.5, 2.8, 4.5),
        });
      }

      // Vertical neon architectural blade signs tucked flush against tower facades
      if ((bucket === 'downtown' || bucket === 'neon') && bh > 28 && rand() > 0.55) {
        const edgeX = bx + (rand() > 0.5 ? subW * 0.5 + 0.18 : -subW * 0.5 - 0.18);
        verticalBlades.push({
          x: edgeX,
          y: podH + bh * 0.34,
          z: bz + (rand() - 0.5) * subD * 0.32,
          h: Math.min(20, bh * 0.36),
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

  // Instanced raised sidewalks
  const swMesh = new THREE.InstancedMesh(boxGeo, sidewalkMat, sidewalkBlocks.length);
  swMesh.receiveShadow = true;
  for (let i = 0; i < sidewalkBlocks.length; i++) {
    const sb = sidewalkBlocks[i];
    dummy.position.set(sb.x, 0.08, sb.z);
    dummy.scale.set(sb.w, 0.24, sb.d);
    dummy.rotation.set(0, 0, 0);
    dummy.updateMatrix();
    swMesh.setMatrixAt(i, dummy.matrix);
  }
  swMesh.instanceMatrix.needsUpdate = true;
  swMesh.computeBoundingSphere();
  group.add(swMesh);

  // Instanced skyscraper shafts
  for (const [key, list] of Object.entries(transformsByMat)) {
    if (list.length === 0) continue;
    const im = new THREE.InstancedMesh(boxGeo, matMap[key], list.length);
    im.receiveShadow = true;
    for (let i = 0; i < list.length; i++) {
      dummy.position.copy(list[i].pos);
      dummy.scale.copy(list[i].scale);
      dummy.rotation.set(0, 0, 0);
      dummy.updateMatrix();
      im.setMatrixAt(i, dummy.matrix);
    }
    im.instanceMatrix.needsUpdate = true;
    im.computeBoundingSphere();
    group.add(im);
  }

  // Instanced podiums & rooftop HVAC
  const podIm = new THREE.InstancedMesh(boxGeo, podiumMat, podiums.length);
  for (let i = 0; i < podiums.length; i++) {
    dummy.position.copy(podiums[i].pos);
    dummy.scale.copy(podiums[i].scale);
    dummy.updateMatrix();
    podIm.setMatrixAt(i, dummy.matrix);
  }
  podIm.instanceMatrix.needsUpdate = true;
  group.add(podIm);

  const hvacIm = new THREE.InstancedMesh(boxGeo, roofHvacMat, hvacUnits.length);
  for (let i = 0; i < hvacUnits.length; i++) {
    dummy.position.copy(hvacUnits[i].pos);
    dummy.scale.copy(hvacUnits[i].scale);
    dummy.updateMatrix();
    hvacIm.setMatrixAt(i, dummy.matrix);
  }
  hvacIm.instanceMatrix.needsUpdate = true;
  group.add(hvacIm);

  // Instanced glowing architectural crown rims, storefronts, & vertical neon blades
  const tmpColor = new THREE.Color();
  const buildNeonInst = (
    list: { x: number; y: number; z: number; sx: number; sy: number; sz: number; color: string }[],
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
      tmpColor.set(it.color).multiplyScalar(1.35);
      im.setColorAt(i, tmpColor);
    }
    im.instanceMatrix.needsUpdate = true;
    if (im.instanceColor) im.instanceColor.needsUpdate = true;
    im.computeBoundingSphere();
    group.add(im);
  };

  buildNeonInst(storefrontBands.map((s) => ({ ...s, sy: 0.48 })));
  buildNeonInst(crownStrips.map((s) => ({ ...s, sy: 0.72 })));
  buildNeonInst(verticalBlades.map((s) => ({ x: s.x, y: s.y, z: s.z, sx: 0.65, sy: s.h, sz: 2.1, color: s.color })));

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
  const poleMat = new THREE.MeshStandardMaterial({ color: 0x1f2937, roughness: 0.42, metalness: 0.85 });
  const bulbGeo = new THREE.BoxGeometry(1.15, 0.16, 0.42);
  const bulbMat = new THREE.MeshBasicMaterial({ color: 0xffffff });
  const poolTex = createUnderglowTexture();
  disposables.push(poolTex);
  const poolGeo = new THREE.PlaneGeometry(17.5, 17.5);
  const poolMat = new THREE.MeshBasicMaterial({
    map: poolTex,
    color: 0xffffff,
    transparent: true,
    opacity: 0.075,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
  });

  const poles = new THREE.InstancedMesh(poleGeo, poleMat, lampPositions.length);
  const arms = new THREE.InstancedMesh(armGeo, poleMat, lampPositions.length);
  const bulbs = new THREE.InstancedMesh(bulbGeo, bulbMat, lampPositions.length);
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
    tmpColor.set(lp.color).multiplyScalar(1.5);
    bulbs.setColorAt(i, tmpColor);

    dummy.position.set(lp.x + dir * 4.5, 0.042, lp.z);
    dummy.rotation.set(-Math.PI / 2, 0, 0);
    dummy.updateMatrix();
    pools.setMatrixAt(i, dummy.matrix);
    tmpColor.set(lp.color);
    pools.setColorAt(i, tmpColor);
  }
  poles.instanceMatrix.needsUpdate = true;
  arms.instanceMatrix.needsUpdate = true;
  bulbs.instanceMatrix.needsUpdate = true;
  pools.instanceMatrix.needsUpdate = true;
  if (bulbs.instanceColor) bulbs.instanceColor.needsUpdate = true;
  if (pools.instanceColor) pools.instanceColor.needsUpdate = true;
  group.add(poles, arms, bulbs, pools);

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
  }
  containers.instanceMatrix.needsUpdate = true;
  if (containers.instanceColor) containers.instanceColor.needsUpdate = true;
  group.add(containers);

  // Coastal trees along Meridian Coast
  const trunkGeo = new THREE.CylinderGeometry(0.24, 0.38, 9.5, 7);
  const trunkMat = new THREE.MeshStandardMaterial({ color: 0x3b2b1e, roughness: 0.9 });
  const canopyGeo = new THREE.ConeGeometry(2.9, 5.2, 8);
  const canopyMat = new THREE.MeshStandardMaterial({ color: 0x0b3628, roughness: 0.85 });
  const treeCoords: [number, number][] = [];
  for (let z = -620; z <= 620; z += 52) {
    if (ROAD_GRID_LINES.some((cross) => Math.abs(z - cross) < 25)) continue;
    treeCoords.push([502, z], [545, z + 20]);
  }
  const trunks = new THREE.InstancedMesh(trunkGeo, trunkMat, treeCoords.length);
  const canopies = new THREE.InstancedMesh(canopyGeo, canopyMat, treeCoords.length);
  for (let i = 0; i < treeCoords.length; i++) {
    const [tx, tz] = treeCoords[i];
    const scale = 0.85 + rand() * 0.4;
    dummy.position.set(tx, 4.75 * scale, tz);
    dummy.scale.set(scale, scale, scale);
    dummy.rotation.set(0, rand() * Math.PI, 0);
    dummy.updateMatrix();
    trunks.setMatrixAt(i, dummy.matrix);
    dummy.position.set(tx, 9.8 * scale, tz);
    dummy.updateMatrix();
    canopies.setMatrixAt(i, dummy.matrix);
  }
  trunks.instanceMatrix.needsUpdate = true;
  canopies.instanceMatrix.needsUpdate = true;
  group.add(trunks, canopies);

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

  // 10. Distant Layered Metropolitan Skyline Silhouette Ring across the Bay
  const skyTowerCount = 68;
  const skyTowerMat = new THREE.MeshStandardMaterial({
    color: 0x070d1c,
    roughness: 0.78,
    metalness: 0.25,
    envMapIntensity: 0.2,
  });
  const skyTowers = new THREE.InstancedMesh(boxGeo, skyTowerMat, skyTowerCount);
  for (let i = 0; i < skyTowerCount; i++) {
    const a = (i / skyTowerCount) * Math.PI * 2 + (rand() - 0.5) * 0.06;
    const dist = 1080 + rand() * 340;
    const th = 75 + rand() * 210;
    const tw = 38 + rand() * 58;
    dummy.position.set(Math.cos(a) * dist, th * 0.5 - 2, Math.sin(a) * dist);
    dummy.scale.set(tw, th, tw * 0.85);
    dummy.rotation.set(0, -a, 0);
    dummy.updateMatrix();
    skyTowers.setMatrixAt(i, dummy.matrix);
  }
  skyTowers.instanceMatrix.needsUpdate = true;
  group.add(skyTowers);

  return {
    group,
    colliders,
    eventMarkers,
    animatedBillboards,
    waterMesh,
    skyMesh: sky.mesh,
    beaconLights,
    dispose: () => {
      for (const d of disposables) d.dispose();
    },
  };
}
