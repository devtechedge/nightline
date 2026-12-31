import * as THREE from 'three';

export interface VehicleDamageRig {
  setDamageLevel: (damage: number, elapsedSec?: number) => void;
  setBrakeHeat: (heat: number) => void;
  dispose: () => void;
}

/**
 * Manages progressive visual damage on vehicles: paint clearcoat dulling &
 * roughness scuffing, cracked windshield sheen tint, flickering damaged
 * headlight/taillight optics, glowing carbon-ceramic brake rotors, and
 * hood heat-smoke indicator state.
 */
export function createVehicleDamageController(params: {
  bodyPaintMat: THREE.MeshPhysicalMaterial;
  headlightMats: THREE.MeshStandardMaterial[];
  brakeRotorMats: THREE.MeshStandardMaterial[];
  glassMat?: THREE.MeshPhysicalMaterial;
}): VehicleDamageRig {
  const baseRoughness = params.bodyPaintMat.roughness;
  const baseClearcoat = params.bodyPaintMat.clearcoat;
  const baseHeadlightIntensities = params.headlightMats.map((m) => m.emissiveIntensity);
  const baseGlassOpacity = params.glassMat?.opacity ?? 0.78;
  const baseGlassColor = params.glassMat?.color.clone();

  return {
    setDamageLevel: (damage: number, elapsedSec = 0) => {
      const d = Math.max(0, Math.min(1, damage));
      params.bodyPaintMat.roughness = Math.min(0.9, baseRoughness + d * 0.44);
      params.bodyPaintMat.clearcoat = Math.max(0.08, baseClearcoat * (1 - d * 0.8));

      // Subtle frosted scuff tint on windshield when heavily damaged
      if (params.glassMat && baseGlassColor) {
        params.glassMat.opacity = Math.min(0.92, baseGlassOpacity + d * 0.12);
        params.glassMat.color.copy(baseGlassColor).lerp(new THREE.Color(0x64748b), d * 0.35);
      }

      // Damaged headlight flicker above 55% wear
      if (d > 0.55) {
        const flicker = Math.sin(elapsedSec * 29 + 1.3) > 0.25 ? 1 : 0.28;
        params.headlightMats.forEach((m, idx) => {
          m.emissiveIntensity = baseHeadlightIntensities[idx] * (1 - (d - 0.55) * 0.55) * (idx === 1 ? flicker : 1);
        });
      }
    },
    setBrakeHeat: (heat: number) => {
      const h = Math.max(0, Math.min(1, heat));
      for (const m of params.brakeRotorMats) {
        if (h > 0.08) {
          m.emissive.setHex(0xff4d00);
          m.emissiveIntensity = h * 2.4;
        } else {
          m.emissiveIntensity = 0;
        }
      }
    },
    dispose: () => {
      // Materials are owned and disposed by the parent VehicleRig
    },
  };
}
