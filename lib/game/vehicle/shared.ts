import * as THREE from 'three';
import type { PaintFinish, VehicleCustomization } from '@/lib/game/types';
import {
  createBrandLogoTexture,
  createBrandWordmarkTexture,
  createCarbonFiberTexture,
  createCarPanelBumpTexture,
  createContactShadowTexture,
  createGrilleMeshTexture,
  createHeadlightPoolTexture,
  createLiveryTexture,
  createTireTreadTexture,
  createUnderglowTexture,
} from '@/lib/game/textures';

export interface CockpitRigHandle {
  group: THREE.Group;
  update: (physics: import('@/lib/game/types').VehiclePhysicsState, redlineRpm: number) => void;
  dispose: () => void;
}

export interface VehicleRig {
  root: THREE.Group;
  bodyGroup: THREE.Group;
  wheels: THREE.Object3D[];
  frontWheelPivots: THREE.Object3D[];
  brakeLightMats: THREE.MeshStandardMaterial[];
  headlightMats: THREE.MeshStandardMaterial[];
  brakeRotorMats?: THREE.MeshStandardMaterial[];
  underglowLight: THREE.Mesh | null;
  headlightPool: THREE.Mesh | null;
  flameMeshes: THREE.Mesh[];
  policeLightRed?: THREE.MeshStandardMaterial;
  policeLightBlue?: THREE.MeshStandardMaterial;
  bodyPaintMat: THREE.MeshPhysicalMaterial;
  isBike: boolean;
  cockpit?: CockpitRigHandle;
  setCockpitView?: (active: boolean) => void;
  setDamageLevel?: (damage: number, elapsedSec?: number) => void;
  setBrakeHeat?: (heat: number) => void;
  setLod?: (tier: 0 | 1 | 2) => void;
  dispose: () => { geometries: number; materials: number };
}

export interface VehicleBuildOptions {
  isPolice?: boolean;
  policeArchetype?: 'interceptor' | 'enforcer' | 'phantom';
  hideBeams?: boolean;
  enableCockpit?: boolean;
}

/**
 * Recursively disposes every unique BufferGeometry and Material owned by a
 * vehicle rig without destroying shared module-level textures.
 */
export function disposeObjectTree(root: THREE.Object3D): { geometries: number; materials: number } {
  const geos = new Set<THREE.BufferGeometry>();
  const mats = new Set<THREE.Material>();
  root.traverse((obj) => {
    if (obj instanceof THREE.Mesh || obj instanceof THREE.Line || obj instanceof THREE.Points) {
      if (obj.geometry) geos.add(obj.geometry);
      const m = obj.material;
      if (Array.isArray(m)) {
        for (const sub of m) if (sub) mats.add(sub);
      } else if (m) {
        mats.add(m);
      }
    }
  });
  for (const g of geos) g.dispose();
  for (const m of mats) m.dispose();
  return { geometries: geos.size, materials: mats.size };
}

// Cached shared procedural PBR assets so multiple cars don't reallocate textures
let cachedShadowTex: THREE.CanvasTexture | null = null;
let cachedUnderglowTex: THREE.CanvasTexture | null = null;
let cachedHeadlightPoolTex: THREE.CanvasTexture | null = null;
let cachedCarbon: { map: THREE.CanvasTexture; bumpMap: THREE.CanvasTexture } | null = null;
let cachedGrilleTex: THREE.CanvasTexture | null = null;
let cachedTireTex: THREE.CanvasTexture | null = null;
let cachedPanelBumpTex: THREE.CanvasTexture | null = null;

const cachedBrandLogos = new Map<string, THREE.CanvasTexture>();
export function getBrandLogoTex(manufacturer: string, accentHex: string): THREE.CanvasTexture {
  const key = `${manufacturer}|${accentHex}`;
  let tex = cachedBrandLogos.get(key);
  if (!tex) {
    tex = createBrandLogoTexture(manufacturer, accentHex);
    cachedBrandLogos.set(key, tex);
  }
  return tex;
}

const cachedBrandWords = new Map<string, THREE.CanvasTexture>();
export function getBrandWordTex(manufacturer: string, modelName: string, accentHex: string): THREE.CanvasTexture {
  const key = `${manufacturer}|${modelName}|${accentHex}`;
  let tex = cachedBrandWords.get(key);
  if (!tex) {
    tex = createBrandWordmarkTexture(manufacturer, modelName, accentHex);
    cachedBrandWords.set(key, tex);
  }
  return tex;
}

/**
 * Explicitly clears & disposes cached procedural vehicle textures and brand
 * logo/wordmark maps to prevent unbounded memory growth across long sessions.
 */
export function clearVehicleTextureCaches(): void {
  for (const tex of cachedBrandLogos.values()) tex.dispose();
  cachedBrandLogos.clear();
  for (const tex of cachedBrandWords.values()) tex.dispose();
  cachedBrandWords.clear();
  cachedShadowTex?.dispose();
  cachedShadowTex = null;
  cachedUnderglowTex?.dispose();
  cachedUnderglowTex = null;
  cachedHeadlightPoolTex?.dispose();
  cachedHeadlightPoolTex = null;
  cachedCarbon?.map.dispose();
  cachedCarbon?.bumpMap.dispose();
  cachedCarbon = null;
  cachedGrilleTex?.dispose();
  cachedGrilleTex = null;
  cachedTireTex?.dispose();
  cachedTireTex = null;
  cachedPanelBumpTex?.dispose();
  cachedPanelBumpTex = null;
}

export function getShadowTex(): THREE.CanvasTexture {
  if (!cachedShadowTex) cachedShadowTex = createContactShadowTexture();
  return cachedShadowTex;
}
export function getUnderglowTex(): THREE.CanvasTexture {
  if (!cachedUnderglowTex) cachedUnderglowTex = createUnderglowTexture();
  return cachedUnderglowTex;
}
export function getHeadlightPoolTex(): THREE.CanvasTexture {
  if (!cachedHeadlightPoolTex) cachedHeadlightPoolTex = createHeadlightPoolTexture();
  return cachedHeadlightPoolTex;
}
export function getCarbonTex() {
  if (!cachedCarbon) cachedCarbon = createCarbonFiberTexture();
  return cachedCarbon;
}
export function getGrilleTex(): THREE.CanvasTexture {
  if (!cachedGrilleTex) cachedGrilleTex = createGrilleMeshTexture();
  return cachedGrilleTex;
}
export function getTireTex(): THREE.CanvasTexture {
  if (!cachedTireTex) cachedTireTex = createTireTreadTexture();
  return cachedTireTex;
}
export function getPanelBumpTex(): THREE.CanvasTexture {
  if (!cachedPanelBumpTex) cachedPanelBumpTex = createCarPanelBumpTexture();
  return cachedPanelBumpTex;
}

export function makePaintMaterial(
  colorHex: string,
  finish: PaintFinish,
  decals: VehicleCustomization['decals'],
): { mat: THREE.MeshPhysicalMaterial; tex: THREE.CanvasTexture | null } {
  let tex: THREE.CanvasTexture | null = null;
  if (decals && decals.length > 0) {
    tex = createLiveryTexture(colorHex, decals);
  }
  const isMetallic = finish === 'metallic' || finish === 'pearlescent';
  const mat = new THREE.MeshPhysicalMaterial({
    color: tex ? 0xffffff : new THREE.Color(colorHex),
    map: tex,
    bumpMap: getPanelBumpTex(),
    bumpScale: 0.0025,
    metalness: finish === 'matte' ? 0.14 : isMetallic ? 0.78 : 0.36,
    roughness: finish === 'matte' ? 0.58 : finish === 'pearlescent' ? 0.14 : 0.18,
    clearcoat: finish === 'matte' ? 0.08 : 1.0,
    clearcoatRoughness: finish === 'matte' ? 0.65 : 0.035,
    iridescence: finish === 'pearlescent' ? 0.9 : 0.0,
    iridescenceIOR: 1.35,
    envMapIntensity: 1.45,
  });
  return { mat, tex };
}

export function makeCarbonMaterial(): THREE.MeshPhysicalMaterial {
  const cf = getCarbonTex();
  return new THREE.MeshPhysicalMaterial({
    color: 0xffffff,
    map: cf.map,
    bumpMap: cf.bumpMap,
    bumpScale: 0.015,
    roughness: 0.28,
    metalness: 0.35,
    clearcoat: 0.85,
    clearcoatRoughness: 0.12,
    envMapIntensity: 1.0,
  });
}

export function buildDetailedWheel(
  radius: number,
  width: number,
  rimStyle: number,
  accentHex: string,
  isFront: boolean,
  logoTex?: THREE.CanvasTexture,
): { pivot: THREE.Group; spin: THREE.Group; rotorMat: THREE.MeshStandardMaterial } {
  const pivot = new THREE.Group();
  const spin = new THREE.Group();
  pivot.add(spin);

  const outerSide = isFront ? 1 : 1;
  const rimR = radius * 0.72;

  // 1. Rounded sculpted tire profile (LatheGeometry with sidewall bulge + tread relief)
  const hw = width * 0.5;
  const profile: THREE.Vector2[] = [
    new THREE.Vector2(rimR * 0.97, -hw * 0.9),
    new THREE.Vector2(radius * 0.89, -hw),
    new THREE.Vector2(radius * 0.985, -hw * 0.86),
    new THREE.Vector2(radius, -hw * 0.55),
    new THREE.Vector2(radius, hw * 0.55),
    new THREE.Vector2(radius * 0.985, hw * 0.86),
    new THREE.Vector2(radius * 0.89, hw),
    new THREE.Vector2(rimR * 0.97, hw * 0.9),
  ];
  const tireGeo = new THREE.LatheGeometry(profile, 28);
  tireGeo.rotateZ(Math.PI / 2);
  const tireMat = new THREE.MeshStandardMaterial({
    color: 0x101319,
    roughness: 0.82,
    metalness: 0.06,
    bumpMap: getTireTex(),
    bumpScale: 0.018,
  });
  const tire = new THREE.Mesh(tireGeo, tireMat);
  tire.castShadow = true;
  spin.add(tire);

  // 2. Dark anodized deep-dish rim barrel + outer polished lip ring
  const barrelMat = new THREE.MeshStandardMaterial({
    color: 0x161b24,
    roughness: 0.25,
    metalness: 0.88,
    envMapIntensity: 1.25,
  });
  const barrel = new THREE.Mesh(
    new THREE.CylinderGeometry(rimR, rimR, width * 0.84, 28, 1, true),
    new THREE.MeshStandardMaterial({
      color: 0x11151d,
      roughness: 0.28,
      metalness: 0.9,
      side: THREE.DoubleSide,
    }),
  );
  barrel.rotation.z = Math.PI / 2;
  spin.add(barrel);

  const lipMat = new THREE.MeshStandardMaterial({
    color: rimStyle === 2 ? 0xe2e8f0 : 0x94a3b8,
    roughness: 0.14,
    metalness: 0.96,
    envMapIntensity: 1.6,
  });
  for (const s of [-1, 1]) {
    const lip = new THREE.Mesh(new THREE.TorusGeometry(rimR * 0.97, 0.022, 8, 28), lipMat);
    lip.rotation.y = Math.PI / 2;
    lip.position.x = s * (width * 0.42);
    spin.add(lip);
  }

  // 3. Sculpted 3D machined-silver forged spokes
  const spokeCount = rimStyle === 1 ? 10 : rimStyle === 2 ? 8 : rimStyle === 3 ? 6 : 5;
  const spokeW = rimStyle === 1 ? 0.028 : rimStyle === 3 ? 0.056 : 0.04;
  const machinedMat = new THREE.MeshStandardMaterial({
    color: rimStyle === 3 ? 0xd4a373 : 0xe2e8f0,
    roughness: 0.16,
    metalness: 0.94,
    envMapIntensity: 1.5,
  });
  const spokeMat = rimStyle === 2 ? barrelMat : machinedMat;
  for (const s of [-1, 1]) {
    const faceX = s * (width * 0.35);
    for (let i = 0; i < spokeCount; i++) {
      const a = (i / spokeCount) * Math.PI * 2;
      if (rimStyle === 0 || rimStyle === 2) {
        for (const spread of [-0.14, 0.14]) {
          const sp = new THREE.Mesh(new THREE.BoxGeometry(0.032, rimR * 0.88, spokeW * 0.72), spokeMat);
          sp.position.set(faceX, Math.cos(a + spread * 0.45) * rimR * 0.44, Math.sin(a + spread * 0.45) * rimR * 0.44);
          sp.rotation.x = -(a + spread * 0.45);
          spin.add(sp);
        }
      } else {
        const sp = new THREE.Mesh(new THREE.BoxGeometry(0.034, rimR * 0.9, spokeW), spokeMat);
        sp.position.set(faceX, Math.cos(a) * rimR * 0.46, Math.sin(a) * rimR * 0.46);
        sp.rotation.x = -a;
        spin.add(sp);
      }
    }

    const hub = new THREE.Mesh(new THREE.CylinderGeometry(rimR * 0.24, rimR * 0.28, 0.06, 16), lipMat);
    hub.rotation.z = Math.PI / 2;
    hub.position.x = s * (width * 0.38);
    spin.add(hub);

    if (logoTex) {
      const cap = new THREE.Mesh(
        new THREE.CircleGeometry(rimR * 0.18, 16),
        new THREE.MeshBasicMaterial({ map: logoTex }),
      );
      cap.position.x = s * (width * 0.415);
      cap.rotation.y = s === 1 ? Math.PI / 2 : -Math.PI / 2;
      spin.add(cap);
    }

    const lugRing = new THREE.Mesh(
      new THREE.TorusGeometry(rimR * 0.19, 0.014, 6, 16),
      new THREE.MeshBasicMaterial({ color: new THREE.Color(accentHex) }),
    );
    lugRing.rotation.y = Math.PI / 2;
    lugRing.position.x = s * (width * 0.405);
    spin.add(lugRing);
  }

  // 4. Cross-drilled metallic brake rotor (heats cherry-red under hard braking)
  const rotorMat = new THREE.MeshStandardMaterial({
    color: 0x64748b,
    emissive: 0xff3300,
    emissiveIntensity: 0,
    roughness: 0.3,
    metalness: 0.92,
  });
  const rotor = new THREE.Mesh(
    new THREE.CylinderGeometry(rimR * 0.72, rimR * 0.72, 0.036, 20),
    rotorMat,
  );
  rotor.rotation.z = Math.PI / 2;
  rotor.position.x = outerSide * -0.02;
  spin.add(rotor);

  // 5. Painted fixed brake caliper
  const caliper = new THREE.Mesh(
    new THREE.BoxGeometry(0.085, rimR * 0.44, rimR * 0.24),
    new THREE.MeshPhysicalMaterial({
      color: new THREE.Color(accentHex),
      roughness: 0.22,
      metalness: 0.35,
      clearcoat: 0.9,
    }),
  );
  caliper.position.set(0.06, rimR * 0.12, rimR * 0.42);
  pivot.add(caliper);

  return { pivot, spin, rotorMat };
}

/**
 * Lightweight far-distance silhouette proxy (LOD2) with emissive head/taillights
 * toggled via VehicleRig.setLod(2) to keep draw calls low across long vistas.
 */
export function buildLodSilhouette(width: number, height: number, length: number, colorHex: string): THREE.Group {
  const g = new THREE.Group();
  const body = new THREE.Mesh(
    new THREE.BoxGeometry(width * 0.96, height * 0.72, length * 0.96),
    new THREE.MeshStandardMaterial({
      color: new THREE.Color(colorHex),
      roughness: 0.35,
      metalness: 0.55,
    }),
  );
  body.position.y = height * 0.44;
  g.add(body);

  const headStrip = new THREE.Mesh(
    new THREE.BoxGeometry(width * 0.82, 0.16, 0.08),
    new THREE.MeshBasicMaterial({ color: 0xe0f2fe }),
  );
  headStrip.position.set(0, height * 0.42, -length * 0.49);
  g.add(headStrip);

  const tailStrip = new THREE.Mesh(
    new THREE.BoxGeometry(width * 0.82, 0.16, 0.08),
    new THREE.MeshBasicMaterial({ color: 0xf43f5e }),
  );
  tailStrip.position.set(0, height * 0.46, length * 0.49);
  g.add(tailStrip);

  g.visible = false;
  return g;
}
