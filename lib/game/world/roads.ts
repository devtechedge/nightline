import * as THREE from 'three';
import { ROAD_GRID_LINES, ROAD_WIDTH, WORLD_HALF_SIZE } from '@/lib/data/districts';
import { createAsphaltTextures } from '@/lib/game/textures';
import type { ColliderAABB } from '@/lib/game/physics';

export interface RoadsHandle {
  groundMat: THREE.MeshStandardMaterial;
  waterMat: THREE.MeshStandardMaterial;
  waterMesh: THREE.Mesh;
  seawallMat: THREE.MeshStandardMaterial;
  nsRoadMat: THREE.MeshStandardMaterial;
  ewRoadMat: THREE.MeshStandardMaterial;
  interMat: THREE.MeshStandardMaterial;
  updateRipples: (elapsedSec: number, wetness: number) => void;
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
  const groundGeo = new THREE.PlaneGeometry(WORLD_HALF_SIZE * 2.2, WORLD_HALF_SIZE * 2.2);
  const ground = new THREE.Mesh(groundGeo, groundMat);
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
  const waterGeo = new THREE.PlaneGeometry(4400, 4400);
  const waterMesh = new THREE.Mesh(waterGeo, waterMat);
  waterMesh.rotation.x = -Math.PI / 2;
  waterMesh.position.y = -0.4;
  group.add(waterMesh);
  disposables.push(groundGeo, groundMat, waterGeo, waterMat);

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

  disposables.push(nsMap, ewMap, nsRoadMat, ewRoadMat, nsGeo, interMat, interGeo, stripeGeo, stripeMat);

  return {
    groundMat,
    waterMat,
    waterMesh,
    seawallMat,
    nsRoadMat,
    ewRoadMat,
    interMat,
    updateRipples: (elapsedSec: number, wetness: number) => {
      rippleUniforms.uTime.value = elapsedSec;
      rippleUniforms.uWet.value = wetness;
    },
  };
}
