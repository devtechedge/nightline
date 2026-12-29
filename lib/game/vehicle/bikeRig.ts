import * as THREE from 'three';
import type { VehicleCustomization, VehicleSpec } from '@/lib/game/types';
import {
  buildDetailedWheel,
  disposeObjectTree,
  getShadowTex,
  getUnderglowTex,
  makeCarbonMaterial,
  makePaintMaterial,
  type VehicleRig,
} from '@/lib/game/vehicle/shared';

export function buildMotorcycleRig(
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
