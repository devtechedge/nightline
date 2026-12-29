import * as THREE from 'three';
import { PaintFinish, VehicleCustomization, VehicleSpec } from '@/lib/game/types';
import {
  createBrandLogoTexture,
  createBrandWordmarkTexture,
  createCarbonFiberTexture,
  createCarPanelBumpTexture,
  createContactShadowTexture,
  createGrilleMeshTexture,
  createHeadlightPoolTexture,
  createLicensePlateTexture,
  createLiveryTexture,
  createTireTreadTexture,
  createUnderglowTexture,
} from '@/lib/game/textures';

export interface VehicleRig {
  root: THREE.Group;
  bodyGroup: THREE.Group;
  wheels: THREE.Object3D[];
  frontWheelPivots: THREE.Object3D[];
  brakeLightMats: THREE.MeshStandardMaterial[];
  headlightMats: THREE.MeshStandardMaterial[];
  underglowLight: THREE.Mesh | null;
  headlightPool: THREE.Mesh | null;
  flameMeshes: THREE.Mesh[];
  policeLightRed?: THREE.MeshStandardMaterial;
  policeLightBlue?: THREE.MeshStandardMaterial;
  bodyPaintMat: THREE.MeshPhysicalMaterial;
  isBike: boolean;
  setDamageLevel?: (damage: number) => void;
  dispose: () => { geometries: number; materials: number };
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
function getBrandLogoTex(manufacturer: string, accentHex: string): THREE.CanvasTexture {
  const key = `${manufacturer}|${accentHex}`;
  let tex = cachedBrandLogos.get(key);
  if (!tex) {
    tex = createBrandLogoTexture(manufacturer, accentHex);
    cachedBrandLogos.set(key, tex);
  }
  return tex;
}
const cachedBrandWords = new Map<string, THREE.CanvasTexture>();
function getBrandWordTex(manufacturer: string, modelName: string, accentHex: string): THREE.CanvasTexture {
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

function getShadowTex(): THREE.CanvasTexture {
  if (!cachedShadowTex) cachedShadowTex = createContactShadowTexture();
  return cachedShadowTex;
}
function getUnderglowTex(): THREE.CanvasTexture {
  if (!cachedUnderglowTex) cachedUnderglowTex = createUnderglowTexture();
  return cachedUnderglowTex;
}
function getHeadlightPoolTex(): THREE.CanvasTexture {
  if (!cachedHeadlightPoolTex) cachedHeadlightPoolTex = createHeadlightPoolTexture();
  return cachedHeadlightPoolTex;
}
function getCarbonTex() {
  if (!cachedCarbon) cachedCarbon = createCarbonFiberTexture();
  return cachedCarbon;
}
function getGrilleTex(): THREE.CanvasTexture {
  if (!cachedGrilleTex) cachedGrilleTex = createGrilleMeshTexture();
  return cachedGrilleTex;
}
function getTireTex(): THREE.CanvasTexture {
  if (!cachedTireTex) cachedTireTex = createTireTreadTexture();
  return cachedTireTex;
}
function getPanelBumpTex(): THREE.CanvasTexture {
  if (!cachedPanelBumpTex) cachedPanelBumpTex = createCarPanelBumpTexture();
  return cachedPanelBumpTex;
}

function makePaintMaterial(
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

function makeCarbonMaterial(): THREE.MeshPhysicalMaterial {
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

function buildDetailedWheel(
  radius: number,
  width: number,
  rimStyle: number,
  accentHex: string,
  isFront: boolean,
  logoTex?: THREE.CanvasTexture,
): { pivot: THREE.Group; spin: THREE.Group } {
  const pivot = new THREE.Group();
  const spin = new THREE.Group();
  pivot.add(spin);

  const outerSide = isFront ? 1 : 1; // wheel sits symmetrically on pivot, rim face set externally via x mirror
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

  // 3. Sculpted 3D machined-silver forged spokes (bright metallic catchlight in sunny daylight!)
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

    // Recessed center lock hub + branded logo cap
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

  // 4. Cross-drilled metallic brake rotor (spins with wheel)
  const rotor = new THREE.Mesh(
    new THREE.CylinderGeometry(rimR * 0.72, rimR * 0.72, 0.036, 20),
    new THREE.MeshStandardMaterial({ color: 0x64748b, roughness: 0.3, metalness: 0.92 }),
  );
  rotor.rotation.z = Math.PI / 2;
  rotor.position.x = outerSide * -0.02;
  spin.add(rotor);

  // 5. Painted Brembo-style fixed brake caliper (mounted on non-spinning pivot!)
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

  return { pivot, spin };
}

function buildMotorcycle(
  spec: VehicleSpec,
  customization: VehicleCustomization,
  isPolice = false,
): VehicleRig {
  const root = new THREE.Group();
  const bodyGroup = new THREE.Group();
  root.add(bodyGroup);
  const g = spec.geometry;
  const { mat: bodyPaintMat, tex: liveryTex } = makePaintMaterial(
    isPolice ? '#f8fafc' : customization.paintColor,
    isPolice ? 'metallic' : customization.paintFinish,
    isPolice ? [] : customization.decals,
  );
  const baseRoughness = bodyPaintMat.roughness;
  const baseClearcoat = bodyPaintMat.clearcoat;
  const darkMat = new THREE.MeshStandardMaterial({ color: 0x0f141d, roughness: 0.55, metalness: 0.45 });
  const chromeMat = new THREE.MeshStandardMaterial({ color: 0xe2e8f0, roughness: 0.14, metalness: 0.95 });
  const carbonMat = makeCarbonMaterial();

  const frontW = buildDetailedWheel(g.wheelRadius, g.wheelWidth * 0.72, customization.rims, customization.paintAccent, true);
  frontW.pivot.position.set(0, g.wheelRadius, -g.wheelbase * 0.5);
  root.add(frontW.pivot);

  const rearW = buildDetailedWheel(g.wheelRadius * 1.03, g.wheelWidth * 1.15, customization.rims, customization.paintAccent, false);
  rearW.pivot.position.set(0, g.wheelRadius * 1.03, g.wheelbase * 0.5);
  root.add(rearW.pivot);

  // Trellis chassis & sculpted fuel tank fairing
  const tankShape = new THREE.Shape();
  tankShape.moveTo(-0.92, 0.28);
  tankShape.quadraticCurveTo(-0.62, 0.68, -0.1, 0.66);
  tankShape.quadraticCurveTo(0.28, 0.46, 0.52, 0.52);
  tankShape.lineTo(0.88, 0.68);
  tankShape.lineTo(0.92, 0.48);
  tankShape.lineTo(0.2, 0.22);
  tankShape.lineTo(-0.7, 0.2);
  tankShape.closePath();

  const fairingGeo = new THREE.ExtrudeGeometry(tankShape, {
    depth: 0.42,
    bevelEnabled: true,
    bevelThickness: 0.08,
    bevelSize: 0.04,
    bevelSegments: 3,
  });
  fairingGeo.center();
  fairingGeo.rotateY(-Math.PI / 2);
  const fairing = new THREE.Mesh(fairingGeo, bodyPaintMat);
  fairing.position.set(0, 0.72, -0.05);
  bodyGroup.add(fairing);

  // Inverted front forks
  for (const fx of [-0.14, 0.14]) {
    const fork = new THREE.Mesh(new THREE.CylinderGeometry(0.032, 0.028, 0.78, 10), chromeMat);
    fork.position.set(fx, 0.6, -g.wheelbase * 0.4);
    fork.rotation.x = 0.34;
    bodyGroup.add(fork);
  }

  // Twin aggressive LED projector eyes
  const headMat = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    emissive: 0xe0f2fe,
    emissiveIntensity: 3.6,
  });
  for (const hx of [-0.11, 0.11]) {
    const eye = new THREE.Mesh(new THREE.BoxGeometry(0.11, 0.06, 0.08), headMat);
    eye.position.set(hx, 0.85, -0.96);
    bodyGroup.add(eye);
  }

  const tailMat = new THREE.MeshStandardMaterial({
    color: 0xf43f5e,
    emissive: 0xe11d48,
    emissiveIntensity: 2.8,
  });
  const tail = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.065, 0.08), tailMat);
  tail.position.set(0, 0.94, 0.96);
  bodyGroup.add(tail);

  // Carbon exhaust silencer
  const pipe = new THREE.Mesh(new THREE.CylinderGeometry(0.058, 0.068, 0.62, 12), carbonMat);
  pipe.rotation.x = Math.PI / 2 + 0.18;
  pipe.position.set(0.26, 0.56, 0.62);
  bodyGroup.add(pipe);

  // Tucked sport rider silhouette
  const torso = new THREE.Mesh(new THREE.CapsuleGeometry(0.19, 0.48, 6, 12), darkMat);
  torso.position.set(0, 1.18, 0.04);
  torso.rotation.x = -0.82;
  bodyGroup.add(torso);
  const helmet = new THREE.Mesh(
    new THREE.SphereGeometry(0.165, 16, 16),
    new THREE.MeshPhysicalMaterial({ color: 0x0a0f18, roughness: 0.1, metalness: 0.6, clearcoat: 1.0 }),
  );
  helmet.position.set(0, 1.44, -0.22);
  bodyGroup.add(helmet);

  const flameMeshes: THREE.Mesh[] = [];
  const flame = new THREE.Mesh(
    new THREE.ConeGeometry(0.06, 0.9, 10),
    new THREE.MeshBasicMaterial({ color: 0x22d3ee, transparent: true, opacity: 0.9 }),
  );
  flame.rotation.x = Math.PI / 2;
  flame.position.set(0.26, 0.64, 1.18);
  flame.visible = false;
  bodyGroup.add(flame);
  flameMeshes.push(flame);

  const shadow = new THREE.Mesh(
    new THREE.PlaneGeometry(1.15, 2.75),
    new THREE.MeshBasicMaterial({ map: getShadowTex(), transparent: true, opacity: 0.85, depthWrite: false }),
  );
  shadow.rotation.x = -Math.PI / 2;
  shadow.position.y = 0.025;
  root.add(shadow);

  let underglowLight: THREE.Mesh | null = null;
  if (customization.neonEnabled) {
    underglowLight = new THREE.Mesh(
      new THREE.PlaneGeometry(1.3, 2.4),
      new THREE.MeshBasicMaterial({
        map: getUnderglowTex(),
        color: new THREE.Color(customization.neonColor),
        transparent: true,
        opacity: 0.52,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
      }),
    );
    underglowLight.rotation.x = -Math.PI / 2;
    underglowLight.position.y = 0.036;
    root.add(underglowLight);
  }

  let policeLightRed: THREE.MeshStandardMaterial | undefined;
  let policeLightBlue: THREE.MeshStandardMaterial | undefined;
  if (isPolice) {
    const mast = new THREE.Mesh(new THREE.CylinderGeometry(0.022, 0.026, 0.56, 8), chromeMat);
    mast.position.set(0.24, 1.04, 0.86);
    bodyGroup.add(mast);

    policeLightRed = new THREE.MeshStandardMaterial({
      color: 0xff2244,
      emissive: 0xff2244,
      emissiveIntensity: 3.4,
      roughness: 0.2,
    });
    policeLightBlue = new THREE.MeshStandardMaterial({
      color: 0x3b82f6,
      emissive: 0x3b82f6,
      emissiveIntensity: 3.4,
      roughness: 0.2,
    });
    const redPod = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.08, 0.14), policeLightRed);
    redPod.position.set(-0.22, 0.94, 0.84);
    bodyGroup.add(redPod);
    const bluePod = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.08, 0.14), policeLightBlue);
    bluePod.position.set(0.24, 1.32, 0.86);
    bodyGroup.add(bluePod);
  }

  let disposed = false;
  return {
    root,
    bodyGroup,
    wheels: [frontW.spin, rearW.spin],
    frontWheelPivots: [frontW.pivot],
    brakeLightMats: [tailMat],
    headlightMats: [headMat],
    underglowLight: isPolice ? null : underglowLight,
    headlightPool: null,
    flameMeshes,
    policeLightRed,
    policeLightBlue,
    bodyPaintMat,
    isBike: true,
    setDamageLevel: (damage: number) => {
      const d = Math.max(0, Math.min(1, damage));
      bodyPaintMat.roughness = Math.min(0.88, baseRoughness + d * 0.42);
      bodyPaintMat.clearcoat = Math.max(0.1, baseClearcoat * (1 - d * 0.78));
    },
    dispose: () => {
      if (disposed) return { geometries: 0, materials: 0 };
      disposed = true;
      liveryTex?.dispose();
      return disposeObjectTree(root);
    },
  };
}

export interface VehicleBuildOptions {
  isPolice?: boolean;
  policeArchetype?: 'interceptor' | 'enforcer' | 'phantom';
  hideBeams?: boolean;
}

export function buildVehicleMesh(
  spec: VehicleSpec,
  customization: VehicleCustomization,
  options: VehicleBuildOptions = {},
): VehicleRig {
  if (spec.geometry.isBike) {
    return buildMotorcycle(spec, customization, Boolean(options.isPolice));
  }

  const root = new THREE.Group();
  const bodyGroup = new THREE.Group();
  root.add(bodyGroup);

  const g = spec.geometry;
  const rideOffset = Math.max(-0.07, Math.min(0.07, customization.rideHeight));
  const kitScale = 1 + customization.bodyKit * 0.035;
  const bodyW = g.width * kitScale;
  const halfL = g.length * 0.5;
  const wbHalf = g.wheelbase * 0.5;
  const wheelR = g.wheelRadius;
  const sillY = wheelR * 0.54 + rideOffset;
  const lowerH = Math.max(0.46, (g.height - g.cabinHeight) * 0.72);
  const trackHalf = g.trackWidth * 0.5 + customization.bodyKit * 0.028;

  const paintColor = options.isPolice
    ? options.policeArchetype === 'phantom'
      ? '#0a0f18'
      : options.policeArchetype === 'enforcer'
        ? '#1e293b'
        : '#f1f5f9'
    : customization.paintColor;

  const { mat: bodyPaintMat, tex: liveryTex } = makePaintMaterial(
    paintColor,
    options.isPolice ? 'metallic' : customization.paintFinish,
    options.isPolice ? [] : customization.decals,
  );
  const carbonMat = makeCarbonMaterial();
  const darkTrimMat = new THREE.MeshStandardMaterial({
    color: 0x0a0e15,
    roughness: 0.62,
    metalness: 0.28,
  });
  const grilleMat = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    map: getGrilleTex(),
    roughness: 0.55,
    metalness: 0.5,
  });
  const chromeMat = new THREE.MeshStandardMaterial({
    color: 0xe2e8f0,
    roughness: 0.12,
    metalness: 0.96,
    envMapIntensity: 1.5,
  });
  const glassMat = new THREE.MeshPhysicalMaterial({
    color: 0x0c1b2e,
    roughness: 0.035,
    metalness: 0.56,
    clearcoat: 1.0,
    clearcoatRoughness: 0.02,
    transparent: true,
    opacity: 0.78,
    depthWrite: false,
    envMapIntensity: 1.75,
  });
  const drlWhiteMat = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    emissive: 0xdbeafe,
    emissiveIntensity: 3.4,
    roughness: 0.05,
  });
  const projectorMat = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    emissive: 0xf8fafc,
    emissiveIntensity: 4.2,
    roughness: 0.05,
  });
  const tailLightMat = new THREE.MeshStandardMaterial({
    color: 0xf43f5e,
    emissive: 0xe11d48,
    emissiveIntensity: 2.6,
    roughness: 0.12,
  });
  const amberMat = new THREE.MeshStandardMaterial({
    color: 0xf59e0b,
    emissive: 0xf59e0b,
    emissiveIntensity: 2.2,
    roughness: 0.2,
  });

  // 1. True Smooth Parametric Multi-Station Lofted Sports-Coupe Body (zero diagonal ExtrudeGeometry creases!)
  const archR = wheelR * 1.13;
  const buildSmoothLoftedChassis = (): THREE.BufferGeometry => {
    const nz = 30;
    const nt = 24;
    const positions: number[] = [];
    const uvs: number[] = [];
    const indices: number[] = [];

    const maxBodyY = sillY + lowerH * 1.16;

    // Smooth longitudinal profile helpers (zNorm: -1 nose -> +1 tail)
    const sampleProfile = (zNorm: number) => {
      const z = zNorm * halfL;

      // Bottom edge: low front chin, rocker between axles, gentle rear diffuser kickup
      let yBot = sillY + 0.04;
      if (zNorm < -0.78) {
        yBot += Math.pow((-zNorm - 0.78) / 0.22, 1.5) * 0.09;
      } else if (zNorm > 0.72) {
        yBot += Math.pow((zNorm - 0.72) / 0.28, 1.6) * 0.14;
      }

      // Top shoulder/beltline/hood/deck profile (keep fender line smoothly above front wheel arch crest!)
      let yTop = sillY + lowerH * 1.06;
      if (zNorm < -0.32) {
        const t = (-zNorm - 0.32) / 0.68;
        const drop = Math.pow(t, 1.55) * (0.36 + g.hoodSlope * 0.1);
        yTop = sillY + lowerH * (1.06 - drop);
      } else if (zNorm > 0.42) {
        const t = (zNorm - 0.42) / 0.58;
        const hump = Math.sin(t * Math.PI * 0.85) * 0.13;
        yTop = sillY + lowerH * (1.06 + hump - t * 0.08);
      }

      // Plan-view width: tapered aerodynamic nose, flared fenders over axles, sculpted concave door waist!
      let hw = bodyW * 0.5;
      if (zNorm < -0.58) {
        hw *= 1 - Math.pow((-zNorm - 0.58) / 0.42, 1.7) * 0.18;
      } else if (zNorm > 0.66) {
        hw *= 1 - Math.pow((zNorm - 0.66) / 0.34, 1.7) * 0.12;
      }
      // Muscular wheel-arch shoulder flares right over front & rear axles
      const dFront = Math.abs(z - -wbHalf) / (wheelR * 1.85);
      const dRear = Math.abs(z - wbHalf) / (wheelR * 1.95);
      const flare =
        (dFront < 1 ? Math.pow(Math.cos(dFront * Math.PI * 0.5), 1.6) * 0.068 : 0) +
        (dRear < 1 ? Math.pow(Math.cos(dRear * Math.PI * 0.5), 1.6) * 0.088 : 0);
      // Subtle sculpted door waist tuck between axles
      const waist = Math.abs(zNorm) < 0.36 ? Math.cos((zNorm / 0.36) * Math.PI * 0.5) * 0.045 : 0;
      hw = hw * (1 + flare - waist);

      return { z, yBot, yTop, hw };
    };

    // Superellipse ring parameterized counter-clockwise looking from -Z toward +Z
    for (let iz = 0; iz <= nz; iz++) {
      const zNorm = -1 + (iz / nz) * 2;
      const { z, yBot, yTop, hw } = sampleProfile(zNorm);
      const midY = (yBot + yTop) * 0.5;
      const hh = (yTop - yBot) * 0.5;

      // Nose/tail longitudinal softening
      const endRound = Math.abs(zNorm) > 0.9 ? 1 - Math.pow((Math.abs(zNorm) - 0.9) / 0.1, 2) * 0.24 : 1;

      for (let it = 0; it <= nt; it++) {
        const u = it / nt;
        const a = u * Math.PI * 2;
        const ca = Math.cos(a);
        const sa = Math.sin(a);
        // Squircle exponent creates crisp modern automotive shoulders instead of a sausage
        const px = Math.sign(ca) * Math.pow(Math.abs(ca), 0.52);
        const py = Math.sign(sa) * Math.pow(Math.abs(sa), 0.46);

        let x = px * hw * endRound;
        let y = midY + py * hh * (0.94 + endRound * 0.06);

        // Sculpted upper fender/beltline tumblehome so light rolls cleanly down the flanks
        const yNorm = Math.max(0, Math.min(1, (y - yBot) / Math.max(0.08, yTop - yBot)));
        if (yNorm > 0.55) {
          x *= 1 - Math.pow((yNorm - 0.55) / 0.45, 1.8) * 0.085;
        }
        // Subtle lower rocker pinch under doors
        if (yNorm < 0.28) {
          x *= 1 - Math.pow((0.28 - yNorm) / 0.28, 1.5) * 0.09;
        }
        // Slight central hood/deck crown camber for liquid specular highlight across width
        if (yNorm > 0.72) {
          const xFrac = Math.min(1, Math.abs(px));
          y += (1 - xFrac * xFrac) * 0.055;
        }

        // Carve crisp circular wheel-well clearance pockets strictly below the hood crest
        for (const ax of [-wbHalf, wbHalf]) {
          const dz = z - ax;
          const dy = y - wheelR;
          const d = Math.hypot(dz, dy);
          if (y < wheelR + archR * 0.72 && d < archR * 1.04 && Math.abs(x) > trackHalf * 0.56) {
            const blend = 1 - Math.max(0, Math.min(1, (d - archR * 0.84) / (archR * 0.2)));
            const hFade = Math.max(0, Math.min(1, (wheelR + archR * 0.72 - y) / (archR * 0.28)));
            x *= 1 - blend * hFade * 0.42;
          }
        }

        // Gently wrap nose/tail corners back into bumpers
        const zWrap = Math.abs(zNorm) > 0.85 ? -Math.sign(zNorm) * Math.pow(Math.abs(px), 2.2) * 0.14 : 0;

        positions.push(x, Math.min(maxBodyY + 0.08, y), z + zWrap);
        // Planar top/side livery UV mapping aligned with car length
        uvs.push(u, (zNorm + 1) * 0.5);
      }
    }

    const ring = nt + 1;
    for (let iz = 0; iz < nz; iz++) {
      for (let it = 0; it < nt; it++) {
        const a = iz * ring + it;
        const b = a + 1;
        const c = (iz + 1) * ring + it;
        const d = c + 1;
        // Outward CCW winding when theta increases +X -> +Y -> -X -> -Y looking toward +Z
        indices.push(a, b, c);
        indices.push(b, d, c);
      }
    }

    // Cap front nose & rear tail seamlessly
    const addCap = (iz: number, zOffset: number, flip: boolean) => {
      const p = sampleProfile(iz === 0 ? -1 : 1);
      const centerIdx = positions.length / 3;
      positions.push(0, (p.yBot + p.yTop) * 0.5, p.z + zOffset);
      uvs.push(0.5, iz === 0 ? 0 : 1);
      for (let it = 0; it < nt; it++) {
        const a = iz * ring + it;
        const b = a + 1;
        if (flip) indices.push(centerIdx, b, a);
        else indices.push(centerIdx, a, b);
      }
    };
    addCap(0, -0.02, false);
    addCap(nz, 0.02, true);

    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
    geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
    geo.setIndex(indices);
    geo.computeVertexNormals();
    return geo;
  };

  const chassisGeo = buildSmoothLoftedChassis();
  const chassisMesh = new THREE.Mesh(chassisGeo, bodyPaintMat);
  chassisMesh.castShadow = true;
  chassisMesh.receiveShadow = true;
  bodyGroup.add(chassisMesh);

  // Dark deep wheel-well arch liners kept strictly BELOW hood/fender crest + painted widebody fender lips
  for (const ax of [-wbHalf, wbHalf]) {
    for (const side of [-1, 1]) {
      const drum = new THREE.Mesh(
        new THREE.CylinderGeometry(wheelR * 1.01, wheelR * 1.01, g.wheelWidth * 0.82, 22, 1, true),
        darkTrimMat,
      );
      drum.rotation.z = Math.PI / 2;
      drum.position.set(side * (trackHalf * 0.74), wheelR * 0.96, ax);
      bodyGroup.add(drum);

      // Flared sculpted fender over-arch lip (expands with bodyKit upgrades!)
      const flareW = 0.056 + customization.bodyKit * 0.036;
      const flare = new THREE.Mesh(
        new THREE.TorusGeometry(archR * 0.99, flareW, 10, 24, Math.PI),
        customization.bodyKit >= 2 ? carbonMat : bodyPaintMat,
      );
      flare.rotation.y = Math.PI / 2;
      flare.position.set(side * (bodyW * 0.478 + customization.bodyKit * 0.015), wheelR * 0.98, ax);
      bodyGroup.add(flare);
    }
  }

  // Flush sculpted hood center vent (sits neatly inside sloped hood contour)
  if (customization.hood > 0 && !options.isPolice) {
    const ventW = bodyW * (customization.hood === 2 ? 0.44 : 0.28);
    const hoodVent = new THREE.Mesh(new THREE.BoxGeometry(ventW, 0.025, g.length * 0.17), carbonMat);
    hoodVent.position.set(0, sillY + lowerH * 0.96, -halfL + g.length * 0.24);
    hoodVent.rotation.x = 0.24 + g.hoodSlope * 0.12;
    bodyGroup.add(hoodVent);
  }

  // 2. Smooth Parametric Fastback Cabin Greenhouse (sleek low aggressive supercar/sports-coupe stance)
  const cHalf = g.cabinLength * 0.56;
  const cabinBaseY = sillY + lowerH * 0.96;
  const roofH = g.cabinHeight * 0.74;
  const rakeFront = g.archetype === 'hypercar' || g.archetype === 'supercar' ? 0.9 : 0.72;
  const rakeRear = g.archetype === 'muscle' || g.archetype === 'jdm' || g.archetype === 'gt' ? 0.9 : 0.68;
  const cabinW = bodyW * 0.86;
  const tumblehome = 0.7;

  const buildSmoothCabinGlass = (): THREE.BufferGeometry => {
    const nz = 20;
    const nt = 20;
    const positions: number[] = [];
    const indices: number[] = [];

    for (let iz = 0; iz <= nz; iz++) {
      const zNorm = -1 + (iz / nz) * 2;
      const zLocal = zNorm * cHalf;
      // Smooth fastback arch height profile along cabin length
      let hFrac = 1.0;
      if (zLocal < -cHalf + rakeFront) {
        const t = Math.max(0, (zLocal + cHalf) / rakeFront);
        hFrac = Math.pow(Math.sin(t * Math.PI * 0.5), 0.72);
      } else if (zLocal > cHalf - rakeRear) {
        const t = Math.max(0, (cHalf - zLocal) / rakeRear);
        hFrac = Math.pow(Math.sin(t * Math.PI * 0.5), 0.82);
      } else {
        // Gentle crowned roof arch center
        const mid = (zLocal + (cHalf - rakeRear) - (-cHalf + rakeFront)) / Math.max(0.2, cHalf * 2 - rakeFront - rakeRear);
        hFrac = 1.0 + Math.sin(Math.max(0, Math.min(1, mid)) * Math.PI) * 0.08;
      }
      const h = Math.max(0.06, roofH * hFrac);
      const baseHW = cabinW * 0.5 * (1 - Math.pow(Math.abs(zNorm), 2.6) * 0.16);

      for (let it = 0; it <= nt; it++) {
        const a = (it / nt) * Math.PI; // upper dome 0 (right) -> PI (left)
        const ca = Math.cos(a);
        const sa = Math.sin(a);
        const px = Math.sign(ca) * Math.pow(Math.abs(ca), 0.55);
        const py = Math.pow(Math.max(0, sa), 0.52);

        const x = px * baseHW * (1 - py * (1 - tumblehome));
        const y = py * h;
        // Slight curved windscreen wrap along front/rear glass corners
        const zWrap = -Math.sign(zNorm) * Math.pow(Math.abs(px), 2.2) * (Math.abs(zNorm) > 0.7 ? 0.08 : 0);
        positions.push(x, y, zLocal + zWrap);
      }
    }

    const ring = nt + 1;
    for (let iz = 0; iz < nz; iz++) {
      for (let it = 0; it < nt; it++) {
        const a = iz * ring + it;
        const b = a + 1;
        const c = (iz + 1) * ring + it;
        const d = c + 1;
        indices.push(a, b, c);
        indices.push(b, d, c);
      }
    }

    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
    geo.setIndex(indices);
    geo.computeVertexNormals();
    return geo;
  };

  // Dark sculpted cockpit interior visible through semi-translucent tinted safety glass
  const interiorMat = new THREE.MeshStandardMaterial({ color: 0x11151d, roughness: 0.9, metalness: 0.06 });
  const seatLeatherMat = new THREE.MeshStandardMaterial({ color: 0x1c212b, roughness: 0.72, metalness: 0.1 });
  const interiorGroup = new THREE.Group();
  interiorGroup.position.set(0, cabinBaseY, g.cabinOffset);
  const floorPan = new THREE.Mesh(new THREE.BoxGeometry(cabinW * 0.78, 0.08, cHalf * 1.45), interiorMat);
  floorPan.position.set(0, 0.03, 0.04);
  interiorGroup.add(floorPan);
  const dashSlab = new THREE.Mesh(new THREE.BoxGeometry(cabinW * 0.76, 0.24, 0.38), interiorMat);
  dashSlab.position.set(0, 0.15, -cHalf * 0.42);
  interiorGroup.add(dashSlab);
  const consoleRidge = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.16, cHalf * 1.05), interiorMat);
  consoleRidge.position.set(0, 0.12, 0.02);
  interiorGroup.add(consoleRidge);
  const steeringWheel = new THREE.Mesh(
    new THREE.TorusGeometry(0.135, 0.02, 8, 18),
    new THREE.MeshStandardMaterial({ color: 0x262c38, roughness: 0.52, metalness: 0.25 }),
  );
  steeringWheel.position.set(-cabinW * 0.21, 0.26, -cHalf * 0.2);
  steeringWheel.rotation.x = 0.28;
  interiorGroup.add(steeringWheel);
  const rearviewTab = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.048, 0.03), darkTrimMat);
  rearviewTab.position.set(0, roofH * 0.78, -cHalf * 0.34);
  interiorGroup.add(rearviewTab);
  for (const sx of [-cabinW * 0.2, cabinW * 0.2]) {
    const backrest = new THREE.Mesh(new THREE.BoxGeometry(0.32, roofH * 0.62, 0.11), seatLeatherMat);
    backrest.position.set(sx, roofH * 0.34, 0.26);
    backrest.rotation.x = -0.2;
    interiorGroup.add(backrest);
    const headrest = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.14, 0.09), seatLeatherMat);
    headrest.position.set(sx, roofH * 0.68, 0.33);
    interiorGroup.add(headrest);
    const shoulder = new THREE.Mesh(new THREE.BoxGeometry(0.36, 0.1, 0.12), interiorMat);
    shoulder.position.set(sx, roofH * 0.5, 0.29);
    shoulder.rotation.x = -0.2;
    interiorGroup.add(shoulder);
  }
  bodyGroup.add(interiorGroup);

  const cabinGeo = buildSmoothCabinGlass();
  const cabinMesh = new THREE.Mesh(cabinGeo, glassMat);
  cabinMesh.position.set(0, cabinBaseY, g.cabinOffset);
  cabinMesh.castShadow = true;
  cabinMesh.renderOrder = 2;
  bodyGroup.add(cabinMesh);

  // Sculpted body-colored curved roof cap skin matching tumblehome width
  const roofW = cabinW * tumblehome * 0.92;
  const roofLen = Math.max(0.55, cHalf * 2 - rakeFront - rakeRear + 0.16);
  const roofGeo = new THREE.BoxGeometry(roofW, 0.06, roofLen, 8, 1, 6);
  {
    const rp = roofGeo.attributes.position as THREE.BufferAttribute;
    for (let i = 0; i < rp.count; i++) {
      const rx = rp.getX(i);
      const ry = rp.getY(i);
      const rz = rp.getZ(i);
      const xN = rx / Math.max(0.1, roofW * 0.5);
      const zN = rz / Math.max(0.1, roofLen * 0.5);
      rp.setY(i, ry + (1 - xN * xN) * 0.045 + (1 - zN * zN) * 0.035);
    }
    rp.needsUpdate = true;
    roofGeo.computeVertexNormals();
  }
  const roofPanel = new THREE.Mesh(roofGeo, options.isPolice ? darkTrimMat : bodyPaintMat);
  roofPanel.position.set(0, cabinBaseY + roofH * 1.0, g.cabinOffset + (rakeFront - rakeRear) * 0.5);
  bodyGroup.add(roofPanel);

  // Exact point-to-point pillar builder matching tumblehome-pinched glass corners
  const addPillar = (pA: THREE.Vector3, pB: THREE.Vector3, thicknessX: number, thicknessZ: number, mat: THREE.Material) => {
    const dir = new THREE.Vector3().subVectors(pB, pA);
    const len = dir.length();
    const mesh = new THREE.Mesh(new THREE.BoxGeometry(thicknessX, len, thicknessZ), mat);
    mesh.position.copy(pA).addScaledVector(dir, 0.5);
    mesh.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), dir.normalize());
    bodyGroup.add(mesh);
  };

  for (const side of [-1, 1]) {
    const botX = side * (cabinW * 0.48);
    const topX = side * (cabinW * tumblehome * 0.48);
    // A-pillar leaning inward & backward flush along windshield
    addPillar(
      new THREE.Vector3(botX, cabinBaseY + 0.02, g.cabinOffset - cHalf + 0.04),
      new THREE.Vector3(topX, cabinBaseY + roofH * 1.0, g.cabinOffset - cHalf + rakeFront),
      0.046,
      0.062,
      bodyPaintMat,
    );
    // B-pillar flush leaning inward divider
    addPillar(
      new THREE.Vector3(botX, cabinBaseY + 0.04, g.cabinOffset + 0.04),
      new THREE.Vector3(topX, cabinBaseY + roofH * 1.0, g.cabinOffset + 0.04),
      0.038,
      0.068,
      darkTrimMat,
    );
    // C-pillar leaning inward & forward along fastback glass
    addPillar(
      new THREE.Vector3(botX, cabinBaseY + 0.04, g.cabinOffset + cHalf - 0.04),
      new THREE.Vector3(topX, cabinBaseY + roofH * 0.98, g.cabinOffset + cHalf - rakeRear),
      0.054,
      0.1,
      bodyPaintMat,
    );

    // Aerodynamic stalk wing mirrors
    const stalk = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.036, 0.055), darkTrimMat);
    stalk.position.set(side * (bodyW * 0.44), cabinBaseY + 0.06, g.cabinOffset - cHalf * 0.55);
    bodyGroup.add(stalk);
    const mirrorCap = new THREE.Mesh(new THREE.BoxGeometry(0.19, 0.088, 0.12), bodyPaintMat);
    mirrorCap.position.set(side * (bodyW * 0.52), cabinBaseY + 0.09, g.cabinOffset - cHalf * 0.54);
    bodyGroup.add(mirrorCap);

    // Recessed flush door handle
    const handle = new THREE.Mesh(new THREE.BoxGeometry(0.025, 0.03, 0.2), darkTrimMat);
    handle.position.set(side * (bodyW * 0.455), sillY + lowerH * 0.82, g.cabinOffset + 0.16);
    bodyGroup.add(handle);

    // Flush sporty carbon side aero intake scoop trim
    const scoop = new THREE.Mesh(new THREE.BoxGeometry(0.036, 0.19, 0.46), carbonMat);
    scoop.position.set(side * (bodyW * 0.462), sillY + lowerH * 0.52, wbHalf * 0.34);
    bodyGroup.add(scoop);
  }

  // Sporty roof shark-fin antenna
  const sharkFin = new THREE.Mesh(new THREE.BoxGeometry(0.035, 0.11, 0.24), darkTrimMat);
  sharkFin.position.set(0, cabinBaseY + roofH * 1.05, g.cabinOffset + cHalf * 0.22);
  sharkFin.rotation.x = 0.25;
  bodyGroup.add(sharkFin);

  // Twin subtle windshield wipers
  for (const wx of [-0.26, 0.22]) {
    const wiper = new THREE.Mesh(new THREE.BoxGeometry(0.46, 0.022, 0.022), darkTrimMat);
    wiper.position.set(wx, cabinBaseY + 0.04, g.cabinOffset - cHalf - 0.03);
    wiper.rotation.z = -0.06;
    bodyGroup.add(wiper);
  }

  // 3. Low-Profile Carbon Fiber Front Aero Splitter + Side Skirts (tucked cleanly into curved nose!)
  const splitterDepth = 0.14 + customization.frontBumper * 0.05;
  const splitter = new THREE.Mesh(new THREE.BoxGeometry(bodyW * 0.7, 0.036, splitterDepth), carbonMat);
  splitter.position.set(0, sillY + 0.105, -halfL + 0.34 - splitterDepth * 0.15);
  bodyGroup.add(splitter);

  for (const side of [-1, 1]) {
    const endplate = new THREE.Mesh(new THREE.BoxGeometry(0.026, 0.052, 0.12), carbonMat);
    endplate.position.set(side * (bodyW * 0.35), sillY + 0.115, -halfL + 0.34);
    bodyGroup.add(endplate);

    const skirtLen = g.wheelbase - archR * 1.9;
    const skirt = new THREE.Mesh(new THREE.BoxGeometry(0.088 + customization.sideSkirts * 0.02, 0.048, skirtLen), carbonMat);
    skirt.position.set(side * (bodyW * 0.478), sillY + 0.048, 0);
    bodyGroup.add(skirt);
  }

  // 4. Hyper-Detailed Front Fascia (tucked flush into nose curvature!)
  const grilleRecess = new THREE.Mesh(new THREE.BoxGeometry(bodyW * 0.42, 0.17, 0.08), grilleMat);
  grilleRecess.position.set(0, sillY + lowerH * 0.31, -halfL + 0.12);
  bodyGroup.add(grilleRecess);

  for (const side of [-1, 1]) {
    // Side brake-cooling air curtain intakes
    const intake = new THREE.Mesh(new THREE.BoxGeometry(bodyW * 0.12, 0.16, 0.09), grilleMat);
    intake.position.set(side * bodyW * 0.3, sillY + lowerH * 0.32, -halfL + 0.11);
    bodyGroup.add(intake);

    // Recessed smoked headlight bezel housing
    const hlX = side * bodyW * 0.27;
    const hlY = sillY + lowerH * 0.62;
    const bezel = new THREE.Mesh(new THREE.BoxGeometry(bodyW * 0.2, 0.1, 0.1), darkTrimMat);
    bezel.position.set(hlX, hlY, -halfL + 0.12);
    bodyGroup.add(bezel);

    // Sharp glowing L-shaped DRL LED blade
    const drl = new THREE.Mesh(new THREE.BoxGeometry(bodyW * 0.18, 0.022, 0.04), drlWhiteMat);
    drl.position.set(hlX, hlY - 0.032, -halfL + 0.07);
    bodyGroup.add(drl);

    // Dual crisp LED projector optics
    for (const px of [-0.044, 0.044]) {
      const proj = new THREE.Mesh(new THREE.BoxGeometry(0.062, 0.046, 0.035), projectorMat);
      proj.position.set(hlX + side * px, hlY + 0.012, -halfL + 0.068);
      bodyGroup.add(proj);
    }

    // Amber side marker accent
    const marker = new THREE.Mesh(new THREE.BoxGeometry(0.03, 0.028, 0.11), amberMat);
    marker.position.set(side * (bodyW * 0.455), sillY + lowerH * 0.46, -halfL + 0.36);
    bodyGroup.add(marker);
  }

  // 5. Sculpted Rear Fascia (Smoked Bezel + Precision Dual-Blade OLED Tailbar + Carbon Diffuser)
  const rearDeckRecess = new THREE.Mesh(new THREE.BoxGeometry(bodyW * 0.86, 0.18, 0.1), darkTrimMat);
  rearDeckRecess.position.set(0, sillY + lowerH * 0.68, halfL + 0.01);
  bodyGroup.add(rearDeckRecess);

  // Sleek precision thin horizontal OLED taillight bar recessed inside dark smoked bezel
  const tailBar = new THREE.Mesh(new THREE.BoxGeometry(bodyW * 0.78, 0.028, 0.035), tailLightMat);
  tailBar.position.set(0, sillY + lowerH * 0.7, halfL + 0.062);
  bodyGroup.add(tailBar);

  for (const side of [-1, 1]) {
    const tailCorner = new THREE.Mesh(new THREE.BoxGeometry(bodyW * 0.18, 0.062, 0.042), tailLightMat);
    tailCorner.position.set(side * bodyW * 0.32, sillY + lowerH * 0.695, halfL + 0.06);
    bodyGroup.add(tailCorner);
    const tailAccent = new THREE.Mesh(new THREE.BoxGeometry(bodyW * 0.12, 0.022, 0.045), amberMat);
    tailAccent.position.set(side * bodyW * 0.32, sillY + lowerH * 0.64, halfL + 0.062);
    bodyGroup.add(tailAccent);
  }

  // Carbon multi-fin rear diffuser + vertical aero strakes
  const diffuser = new THREE.Mesh(new THREE.BoxGeometry(bodyW * 0.88, 0.22, 0.24), carbonMat);
  diffuser.position.set(0, sillY + 0.14, halfL - 0.04);
  bodyGroup.add(diffuser);
  for (const sx of [-0.36, -0.18, 0.18, 0.36]) {
    const fin = new THREE.Mesh(new THREE.BoxGeometry(0.03, 0.22, 0.28), darkTrimMat);
    fin.position.set(sx * bodyW, sillY + 0.14, halfL + 0.01);
    bodyGroup.add(fin);
  }

  // Burnt-titanium dual/quad exhaust outlets + nitrous flames
  const flameMeshes: THREE.Mesh[] = [];
  const flameMat = new THREE.MeshBasicMaterial({ color: 0x38bdf8, transparent: true, opacity: 0.94 });
  const exPositions =
    customization.exhaust === 2
      ? [-bodyW * 0.28, -bodyW * 0.18, bodyW * 0.18, bodyW * 0.28]
      : [-bodyW * 0.22, bodyW * 0.22];
  for (const ex of exPositions) {
    const tip = new THREE.Mesh(new THREE.CylinderGeometry(0.064, 0.064, 0.24, 14), chromeMat);
    tip.rotation.x = Math.PI / 2;
    tip.position.set(ex, sillY + 0.16, halfL + 0.09);
    bodyGroup.add(tip);

    const bore = new THREE.Mesh(
      new THREE.CylinderGeometry(0.048, 0.048, 0.06, 12),
      new THREE.MeshBasicMaterial({ color: 0x0f172a }),
    );
    bore.rotation.x = Math.PI / 2;
    bore.position.set(ex, sillY + 0.16, halfL + 0.19);
    bodyGroup.add(bore);

    const flame = new THREE.Mesh(new THREE.ConeGeometry(0.08, 1.15, 10), flameMat);
    flame.rotation.x = Math.PI / 2;
    flame.position.set(ex, sillY + 0.16, halfL + 0.72);
    flame.visible = false;
    bodyGroup.add(flame);
    flameMeshes.push(flame);
  }

  // Branded automotive logo emblem + manufacturer wordmark strip (on ALL player, rival, and NPC cars!)
  const brandLogoTex = getBrandLogoTex(spec.manufacturer, customization.paintAccent);
  const brandWordTex = getBrandWordTex(spec.manufacturer, spec.name, customization.paintAccent);
  let plateTex: THREE.CanvasTexture | null = null;
  if (!options.isPolice) {
    // Single crisp raised front nose brand emblem
    const frontBadge = new THREE.Mesh(
      new THREE.CircleGeometry(0.095, 24),
      new THREE.MeshBasicMaterial({ map: brandLogoTex, transparent: true }),
    );
    frontBadge.position.set(0, sillY + lowerH * 0.56, -halfL + 0.01);
    frontBadge.rotation.y = Math.PI;
    frontBadge.rotation.x = -0.24;
    bodyGroup.add(frontBadge);

    // Rear decklid center brand badge
    const rearBadge = new THREE.Mesh(
      new THREE.CircleGeometry(0.078, 24),
      new THREE.MeshBasicMaterial({ map: brandLogoTex, transparent: true }),
    );
    rearBadge.position.set(0, sillY + lowerH * 0.8, halfL + 0.068);
    bodyGroup.add(rearBadge);

    // Manufacturer & model name wordmark strip above plate
    const wordStrip = new THREE.Mesh(
      new THREE.PlaneGeometry(0.82, 0.145),
      new THREE.MeshBasicMaterial({ map: brandWordTex, transparent: true }),
    );
    wordStrip.position.set(0, sillY + lowerH * 0.56, halfL + 0.075);
    bodyGroup.add(wordStrip);

    // Lit license plate mounted cleanly in dark rear bezel alcove
    const plateBezel = new THREE.Mesh(new THREE.BoxGeometry(0.6, 0.175, 0.024), darkTrimMat);
    plateBezel.position.set(0, sillY + lowerH * 0.42, halfL + 0.08);
    bodyGroup.add(plateBezel);
    plateTex = createLicensePlateTexture(customization.licensePlate);
    const plate = new THREE.Mesh(
      new THREE.PlaneGeometry(0.56, 0.14),
      new THREE.MeshBasicMaterial({ map: plateTex }),
    );
    plate.position.set(0, sillY + lowerH * 0.42, halfL + 0.094);
    bodyGroup.add(plate);
  }

  // 6. Sculpted Sporty Rear GT Wing with Swan-Neck Billet Uprights & Carbon Endplates
  if (!options.isPolice) {
    const tier = Math.max(1, customization.spoiler);
    const wingY = sillY + lowerH * 1.14 + (tier === 3 ? 0.54 : tier === 2 ? 0.36 : 0.16);
    const wingW = bodyW * (tier === 3 ? 1.08 : tier === 2 ? 0.98 : 0.88);
    const wingDepth = tier === 3 ? 0.36 : tier === 2 ? 0.28 : 0.2;

    const wingBlade = new THREE.Mesh(
      new THREE.BoxGeometry(wingW, 0.042, wingDepth),
      tier >= 2 ? carbonMat : bodyPaintMat,
    );
    wingBlade.position.set(0, wingY, halfL - 0.12);
    wingBlade.rotation.x = 0.16;
    wingBlade.castShadow = true;
    bodyGroup.add(wingBlade);

    for (const sx of [-wingW * 0.28, wingW * 0.28]) {
      const pylonH = Math.max(0.14, wingY - (sillY + lowerH * 1.0));
      const pylon = new THREE.Mesh(new THREE.BoxGeometry(0.036, pylonH, 0.18), tier >= 2 ? chromeMat : darkTrimMat);
      pylon.position.set(sx, sillY + lowerH * 1.0 + pylonH * 0.5, halfL - 0.18);
      pylon.rotation.x = -0.18;
      bodyGroup.add(pylon);
    }
    for (const ex of [-wingW * 0.5, wingW * 0.5]) {
      const plateEnd = new THREE.Mesh(
        new THREE.BoxGeometry(0.024, tier >= 2 ? 0.24 : 0.14, wingDepth * 1.3),
        tier >= 2 ? carbonMat : bodyPaintMat,
      );
      plateEnd.position.set(ex, wingY - 0.02, halfL - 0.12);
      bodyGroup.add(plateEnd);
    }
  }

  // 7. Police Lightbar & Push Bumper
  let policeLightRed: THREE.MeshStandardMaterial | undefined;
  let policeLightBlue: THREE.MeshStandardMaterial | undefined;
  if (options.isPolice) {
    policeLightRed = new THREE.MeshStandardMaterial({
      color: 0xf43f5e,
      emissive: 0xf43f5e,
      emissiveIntensity: 4.8,
    });
    policeLightBlue = new THREE.MeshStandardMaterial({
      color: 0x38bdf8,
      emissive: 0x0ea5e9,
      emissiveIntensity: 4.8,
    });
    const barY = cabinBaseY + roofH * 1.08;
    const barBase = new THREE.Mesh(new THREE.BoxGeometry(1.18, 0.075, 0.24), darkTrimMat);
    barBase.position.set(0, barY, g.cabinOffset);
    bodyGroup.add(barBase);
    const redBar = new THREE.Mesh(new THREE.BoxGeometry(0.52, 0.095, 0.2), policeLightRed);
    redBar.position.set(-0.29, barY + 0.035, g.cabinOffset);
    bodyGroup.add(redBar);
    const blueBar = new THREE.Mesh(new THREE.BoxGeometry(0.52, 0.095, 0.2), policeLightBlue);
    blueBar.position.set(0.29, barY + 0.035, g.cabinOffset);
    bodyGroup.add(blueBar);
    const bull = new THREE.Mesh(new THREE.BoxGeometry(bodyW * 0.68, 0.36, 0.18), darkTrimMat);
    bull.position.set(0, sillY + 0.28, -halfL - 0.12);
    bodyGroup.add(bull);
  }

  // 8. Four Articulated Forged Wheels & Cross-Drilled Brake Calipers
  const wheels: THREE.Object3D[] = [];
  const frontWheelPivots: THREE.Object3D[] = [];
  const wheelCoords: [number, number, boolean][] = [
    [-trackHalf, -wbHalf, true],
    [trackHalf, -wbHalf, true],
    [-trackHalf, wbHalf, false],
    [trackHalf, wbHalf, false],
  ];
  for (const [wx, wz, isFront] of wheelCoords) {
    const w = buildDetailedWheel(
      wheelR,
      g.wheelWidth,
      customization.rims,
      options.isPolice ? '#f43f5e' : customization.paintAccent,
      isFront,
      brandLogoTex,
    );
    w.pivot.position.set(wx, wheelR, wz);
    root.add(w.pivot);
    wheels.push(w.spin);
    if (isFront) frontWheelPivots.push(w.pivot);
  }

  // 9. Deep Ground Contact Shadow + Asymmetrical Headlight Pools + Soft Underglow
  const shadow = new THREE.Mesh(
    new THREE.PlaneGeometry(bodyW * 1.48, g.length * 1.24),
    new THREE.MeshBasicMaterial({ map: getShadowTex(), transparent: true, opacity: 0.85, depthWrite: false }),
  );
  shadow.rotation.x = -Math.PI / 2;
  shadow.position.y = 0.028;
  root.add(shadow);

  let headlightPool: THREE.Mesh | null = null;
  if (!options.hideBeams) {
    const poolMat = new THREE.MeshBasicMaterial({
      map: getHeadlightPoolTex(),
      color: 0xa5d8ff,
      transparent: true,
      opacity: options.isPolice ? 0.22 : 0.16,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    });
    headlightPool = new THREE.Mesh(new THREE.PlaneGeometry(bodyW * 2.2, 13.5), poolMat);
    headlightPool.rotation.x = -Math.PI / 2;
    headlightPool.position.set(0, 0.048, -halfL - 6.7);
    bodyGroup.add(headlightPool);
  }

  let underglowLight: THREE.Mesh | null = null;
  if (customization.neonEnabled && !options.isPolice) {
    underglowLight = new THREE.Mesh(
      new THREE.PlaneGeometry(bodyW * 1.56, g.length * 1.2),
      new THREE.MeshBasicMaterial({
        map: getUnderglowTex(),
        color: new THREE.Color(customization.neonColor),
        transparent: true,
        opacity: 0.42,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
      }),
    );
    underglowLight.rotation.x = -Math.PI / 2;
    underglowLight.position.y = 0.038;
    root.add(underglowLight);
  }

  const carBaseRoughness = bodyPaintMat.roughness;
  const carBaseClearcoat = bodyPaintMat.clearcoat;
  let carDisposed = false;
  return {
    root,
    bodyGroup,
    wheels,
    frontWheelPivots,
    brakeLightMats: [tailLightMat],
    headlightMats: [drlWhiteMat, projectorMat],
    underglowLight,
    headlightPool,
    flameMeshes,
    policeLightRed,
    policeLightBlue,
    bodyPaintMat,
    isBike: false,
    setDamageLevel: (damage: number) => {
      const d = Math.max(0, Math.min(1, damage));
      bodyPaintMat.roughness = Math.min(0.88, carBaseRoughness + d * 0.42);
      bodyPaintMat.clearcoat = Math.max(0.1, carBaseClearcoat * (1 - d * 0.78));
    },
    dispose: () => {
      if (carDisposed) return { geometries: 0, materials: 0 };
      carDisposed = true;
      liveryTex?.dispose();
      plateTex?.dispose();
      return disposeObjectTree(root);
    },
  };
}
