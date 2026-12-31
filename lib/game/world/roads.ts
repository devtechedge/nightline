import * as THREE from 'three';
import { getGroundHeight, ROAD_GRID_LINES, ROAD_WIDTH, WORLD_HALF_SIZE } from '@/lib/data/districts';
import { createAsphaltTextures } from '@/lib/game/textures';
import type { ColliderAABB } from '@/lib/game/physics';

export type OceanUniforms = {
  [uniform: string]: THREE.IUniform<unknown>;
  uTime: THREE.IUniform<number>;
  uDeepColor: THREE.IUniform<THREE.Color>;
  uShallowColor: THREE.IUniform<THREE.Color>;
  uSkyColor: THREE.IUniform<THREE.Color>;
  uSunColor: THREE.IUniform<THREE.Color>;
  uSunDir: THREE.IUniform<THREE.Vector3>;
  uWetness: THREE.IUniform<number>;
  uDayMix: THREE.IUniform<number>;
  uLightning: THREE.IUniform<number>;
  uWorldHalf: THREE.IUniform<number>;
};

export interface RoadsHandle {
  groundMat: THREE.MeshStandardMaterial;
  oceanMat: THREE.ShaderMaterial;
  oceanUniforms: OceanUniforms;
  waterMesh: THREE.Mesh;
  seawallMat: THREE.MeshStandardMaterial;
  nsRoadMat: THREE.MeshStandardMaterial;
  ewRoadMat: THREE.MeshStandardMaterial;
  interMat: THREE.MeshStandardMaterial;
  updateRipples: (elapsedSec: number, wetness: number) => void;
  updateOcean: (elapsedSec: number, wetness: number, lightningFlash: number) => void;
}

/**
 * Injects animated concentric raindrop ripple sheen into a MeshStandardMaterial
 * via `onBeforeCompile` so puddles visibly shimmer in light/heavy rain with zero
 * shader recompilation when weather changes.
 */
function attachRainRippleShader(
  mat: THREE.MeshStandardMaterial,
  sharedUniforms: { uTime: { value: number }; uWet: { value: number } },
): void {
  mat.onBeforeCompile = (shader) => {
    shader.uniforms.uRippleTime = sharedUniforms.uTime;
    shader.uniforms.uRippleWet = sharedUniforms.uWet;
    shader.vertexShader = shader.vertexShader
      .replace(
        '#include <common>',
        `#include <common>
         varying vec3 vRippleWorldPos;`,
      )
      .replace(
        '#include <worldpos_vertex>',
        `#include <worldpos_vertex>
         vRippleWorldPos = (modelMatrix * vec4(transformed, 1.0)).xyz;`,
      );
    shader.fragmentShader = shader.fragmentShader
      .replace(
        '#include <common>',
        `#include <common>
         uniform float uRippleTime;
         uniform float uRippleWet;
         varying vec3 vRippleWorldPos;
         float nlRippleHash(vec2 p) {
           return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453123);
         }`,
      )
      .replace(
        '#include <roughnessmap_fragment>',
        `#include <roughnessmap_fragment>
         if (uRippleWet > 0.05) {
           vec2 cell = floor(vRippleWorldPos.xz * 0.62);
           vec2 local = fract(vRippleWorldPos.xz * 0.62) - 0.5;
           float seed = nlRippleHash(cell);
           float t = fract(uRippleTime * (0.75 + seed * 0.55) + seed);
           float d = length(local);
           float ring = exp(-abs(d - t * 0.48) * 34.0) * (1.0 - t);
           float wetGloss = 0.48 * uRippleWet;
           roughnessFactor = max(0.14, roughnessFactor * (1.0 - wetGloss) - ring * 0.24 * uRippleWet);
         }`,
      );
  };
}

export function buildRoadNetwork(
  group: THREE.Group,
  colliders: ColliderAABB[],
  maxAniso: number,
  disposables: { dispose: () => void }[],
): RoadsHandle {
  const groundMat = new THREE.MeshStandardMaterial({
    color: 0x060912,
    roughness: 0.9,
    metalness: 0.08,
    envMapIntensity: 0.35,
  });
  const groundGeo = new THREE.PlaneGeometry(WORLD_HALF_SIZE * 2.2, WORLD_HALF_SIZE * 2.2, 64, 64);
  groundGeo.rotateX(-Math.PI / 2);
  const gPos = groundGeo.attributes.position as THREE.BufferAttribute;
  for (let i = 0; i < gPos.count; i++) {
    const wx = gPos.getX(i);
    const wz = gPos.getZ(i);
    gPos.setY(i, getGroundHeight(wx, wz) - 0.06);
  }
  groundGeo.computeVertexNormals();
  const ground = new THREE.Mesh(groundGeo, groundMat);
  ground.receiveShadow = true;
  group.add(ground);

  const oceanUniforms: OceanUniforms = {
    uTime: { value: 0 },
    uDeepColor: { value: new THREE.Color(0x021226) },
    uShallowColor: { value: new THREE.Color(0x0a5d8f) },
    uSkyColor: { value: new THREE.Color(0x74b9f6) },
    uSunColor: { value: new THREE.Color(0xfff4d6) },
    uSunDir: { value: new THREE.Vector3(0.46, 0.56, -0.68).normalize() },
    uWetness: { value: 0 },
    uDayMix: { value: 1 },
    uLightning: { value: 0 },
    uWorldHalf: { value: WORLD_HALF_SIZE },
  };
  const oceanMat = new THREE.ShaderMaterial({
    uniforms: oceanUniforms,
    vertexShader: /* glsl */ `
      uniform float uTime;
      uniform float uWetness;
      varying vec3 vWorldPos;
      void main() {
        vec4 worldPos = modelMatrix * vec4(position, 1.0);
        float swell = 0.08 + uWetness * 0.24;
        worldPos.y += sin(worldPos.x * 0.018 + uTime * 0.85) * swell
                    + cos(worldPos.z * 0.022 + uTime * 0.65) * swell * 0.7;
        vWorldPos = worldPos.xyz;
        gl_Position = projectionMatrix * viewMatrix * worldPos;
      }
    `,
    fragmentShader: /* glsl */ `
      uniform float uTime;
      uniform vec3 uDeepColor;
      uniform vec3 uShallowColor;
      uniform vec3 uSkyColor;
      uniform vec3 uSunColor;
      uniform vec3 uSunDir;
      uniform float uWetness;
      uniform float uDayMix;
      uniform float uLightning;
      uniform float uWorldHalf;
      varying vec3 vWorldPos;

      float waveHeight(vec2 p, float t, float storm) {
        // Layered Gerstner-inspired trochoidal wave profile (sharper crests, flatter troughs)
        float w1 = pow(0.5 + 0.5 * sin(p.x * 0.052 + p.y * 0.026 + t * (1.15 + storm * 0.6)), 1.6) * 0.62;
        float w2 = pow(0.5 + 0.5 * sin(p.x * -0.039 + p.y * 0.068 + t * (1.48 + storm * 0.85)), 1.5) * 0.42;
        float w3 = sin(p.x * 0.145 - p.y * 0.115 + t * (2.25 + storm * 1.15)) * 0.16;
        float w4 = cos(p.x * 0.28 + p.y * 0.22 - t * 2.9) * (0.07 + storm * 0.08);
        return (w1 + w2 + w3 + w4) * (0.78 + storm * 0.92);
      }

      void main() {
        vec2 wp = vWorldPos.xz;
        float eps = 0.85;
        float hC = waveHeight(wp, uTime, uWetness);
        float hL = waveHeight(wp - vec2(eps, 0.0), uTime, uWetness);
        float hR = waveHeight(wp + vec2(eps, 0.0), uTime, uWetness);
        float hD = waveHeight(wp - vec2(0.0, eps), uTime, uWetness);
        float hU = waveHeight(wp + vec2(0.0, eps), uTime, uWetness);
        vec3 N = normalize(vec3((hL - hR) * 0.48, 1.0, (hD - hU) * 0.48));

        vec3 V = normalize(cameraPosition - vWorldPos);
        float fresnel = pow(1.0 - max(dot(N, V), 0.0), 3.6);
        fresnel = clamp(fresnel * 0.85 + 0.08, 0.0, 0.92);

        // Coastal bathymetry: turquoise shallows transitioning to deep bay navy
        float edgeDist = max(abs(wp.x), abs(wp.y)) - uWorldHalf;
        float coastMask = 1.0 - smoothstep(0.0, 72.0, max(0.0, edgeDist));
        vec3 waterCol = mix(uDeepColor, uShallowColor, coastMask * 0.72);

        vec3 reflCol = mix(uSkyColor, vec3(0.08, 0.22, 0.38), uWetness * 0.45);
        float cityGlow = (1.0 - uDayMix) * exp(-max(0.0, edgeDist) * 0.008) * 0.34;
        reflCol += vec3(0.28, 0.46, 0.74) * cityGlow;
        vec3 col = mix(waterCol, reflCol, fresnel);

        // Sun / Moon specular shimmer
        vec3 H = normalize(uSunDir + V);
        float specTight = pow(max(dot(N, H), 0.0), 160.0) * (1.35 + uDayMix * 0.85);
        float specBroad = pow(max(dot(N, H), 0.0), 22.0) * 0.24;
        col += uSunColor * (specTight + specBroad);

        // Trochoidal wave crest whitecaps + animated shoreline surf foam
        float crestFoam = smoothstep(0.86 - uWetness * 0.2, 1.18, hC);
        float foamBand = (1.0 - smoothstep(0.0, 16.0, abs(edgeDist - 2.5)));
        float foamWave = sin(edgeDist * 0.55 - uTime * 2.2 + sin(wp.x * 0.08 + wp.y * 0.08) * 2.0);
        float foam = max(
          crestFoam * (0.45 + uWetness * 0.4),
          foamBand * smoothstep(0.15, 0.85, foamWave + uWetness * 0.35 + 0.25)
        );
        vec3 foamColor = mix(vec3(0.48, 0.62, 0.76), vec3(0.92, 0.96, 1.0), uDayMix * 0.75 + 0.25);
        col = mix(col, foamColor, clamp(foam * 0.68, 0.0, 0.82));

        // Lightning flash sheen across wet bay waves
        col += vec3(0.55, 0.72, 0.98) * uLightning * (0.2 + fresnel * 0.45);

        // Gentle atmospheric fade toward distant horizon
        float dist = length(cameraPosition.xz - wp);
        float horizonFade = smoothstep(750.0, 2150.0, dist);
        col = mix(col, uSkyColor * mix(0.32, 0.92, uDayMix), horizonFade * 0.65);

        gl_FragColor = vec4(col, 1.0);
      }
    `,
  });
  const waterGeo = new THREE.PlaneGeometry(4400, 4400, 64, 64);
  const waterMesh = new THREE.Mesh(waterGeo, oceanMat);
  waterMesh.rotation.x = -Math.PI / 2;
  waterMesh.position.y = -0.4;
  group.add(waterMesh);
  disposables.push(groundGeo, groundMat, waterGeo, oceanMat);

  // Coastal concrete seawall
  const seawallMat = new THREE.MeshStandardMaterial({ color: 0x161d29, roughness: 0.85, metalness: 0.15 });
  disposables.push(seawallMat);
  const wallLen = WORLD_HALF_SIZE * 2 + 8;
  const wallConfigs: [number, number, number, number][] = [
    [0, -WORLD_HALF_SIZE, wallLen, 4],
    [0, WORLD_HALF_SIZE, wallLen, 4],
    [-WORLD_HALF_SIZE, 0, 4, wallLen],
    [WORLD_HALF_SIZE, 0, 4, wallLen],
  ];
  for (const [wx, wz, ww, wd] of wallConfigs) {
    const wGeo = new THREE.BoxGeometry(ww, 2.2, wd);
    const wall = new THREE.Mesh(wGeo, seawallMat);
    wall.position.set(wx, 1.0, wz);
    group.add(wall);
    disposables.push(wGeo);
    colliders.push({
      minX: wx - ww * 0.5,
      maxX: wx + ww * 0.5,
      minZ: wz - wd * 0.5,
      maxZ: wz + wd * 0.5,
      height: 2.2,
    });
  }

  // Wet asphalt road network with puddle roughness + animated rain ripples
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

  const rippleUniforms = { uTime: { value: 0 }, uWet: { value: 0 } };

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
  attachRainRippleShader(nsRoadMat, rippleUniforms);
  attachRainRippleShader(ewRoadMat, rippleUniforms);

  const buildElevatedStripGeo = (axis: 'ns' | 'ew', lineCoord: number, yBias: number) => {
    const geo = new THREE.PlaneGeometry(axis === 'ns' ? ROAD_WIDTH : roadLength, axis === 'ns' ? roadLength : ROAD_WIDTH, axis === 'ns' ? 4 : 96, axis === 'ns' ? 96 : 4);
    geo.rotateX(-Math.PI / 2);
    if (axis === 'ew') {
      // Remap UVs so lane markings run along the X axis
      const uv = geo.attributes.uv as THREE.BufferAttribute;
      for (let i = 0; i < uv.count; i++) {
        const u = uv.getX(i);
        const v = uv.getY(i);
        uv.setXY(i, v, u);
      }
    }
    const pos = geo.attributes.position as THREE.BufferAttribute;
    for (let i = 0; i < pos.count; i++) {
      const lx = pos.getX(i);
      const lz = pos.getZ(i);
      const wx = axis === 'ns' ? lx + lineCoord : lx;
      const wz = axis === 'ew' ? lz + lineCoord : lz;
      pos.setY(i, getGroundHeight(wx, wz) + yBias);
    }
    geo.computeVertexNormals();
    disposables.push(geo);
    return geo;
  };

  for (const lineX of ROAD_GRID_LINES) {
    const road = new THREE.Mesh(buildElevatedStripGeo('ns', lineX, 0.025), nsRoadMat);
    road.position.set(lineX, 0, 0);
    road.receiveShadow = true;
    group.add(road);
  }
  for (const lineZ of ROAD_GRID_LINES) {
    const road = new THREE.Mesh(buildElevatedStripGeo('ew', lineZ, 0.038), ewRoadMat);
    road.position.set(0, 0, lineZ);
    road.receiveShadow = true;
    group.add(road);
  }

  // Intersections & zebra crosswalks
  const interMat = new THREE.MeshStandardMaterial({
    color: 0x0e1116,
    roughnessMap: asphalt.roughnessMap,
    bumpMap: asphalt.bumpMap,
    bumpScale: 0.04,
    roughness: 0.82,
    metalness: 0.14,
    envMapIntensity: 0.22,
  });
  attachRainRippleShader(interMat, rippleUniforms);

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

  disposables.push(nsMap, ewMap, nsRoadMat, ewRoadMat, interMat, interGeo, stripeGeo, stripeMat);

  return {
    groundMat,
    oceanMat,
    oceanUniforms,
    waterMesh,
    seawallMat,
    nsRoadMat,
    ewRoadMat,
    interMat,
    updateRipples: (elapsedSec: number, wetness: number) => {
      rippleUniforms.uTime.value = elapsedSec;
      rippleUniforms.uWet.value = wetness;
    },
    updateOcean: (elapsedSec: number, wetness: number, lightningFlash: number) => {
      oceanUniforms.uTime.value = elapsedSec;
      oceanUniforms.uWetness.value = wetness;
      oceanUniforms.uLightning.value = lightningFlash;
    },
  };
}
