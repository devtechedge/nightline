import * as THREE from 'three';

export interface PoliceEquipmentHandle {
  policeLightRed: THREE.MeshStandardMaterial;
  policeLightBlue: THREE.MeshStandardMaterial;
}

/**
 * Attaches VPD lightbar strobes, push bumper, and archetype-specific tactical
 * trim onto a car rig body group.
 */
export function attachPoliceCarEquipment(opts: {
  bodyGroup: THREE.Group;
  darkTrimMat: THREE.Material;
  cabinBaseY: number;
  roofH: number;
  cabinOffset: number;
  bodyW: number;
  sillY: number;
  halfL: number;
  archetype?: 'interceptor' | 'enforcer' | 'phantom';
}): PoliceEquipmentHandle {
  const { bodyGroup, darkTrimMat, cabinBaseY, roofH, cabinOffset, bodyW, sillY, halfL, archetype } = opts;

  const policeLightRed = new THREE.MeshStandardMaterial({
    color: 0xf43f5e,
    emissive: 0xf43f5e,
    emissiveIntensity: 4.8,
  });
  const policeLightBlue = new THREE.MeshStandardMaterial({
    color: 0x38bdf8,
    emissive: 0x0ea5e9,
    emissiveIntensity: 4.8,
  });

  const barY = cabinBaseY + roofH * 1.08;
  const barBase = new THREE.Mesh(new THREE.BoxGeometry(1.18, 0.075, 0.24), darkTrimMat);
  barBase.position.set(0, barY, cabinOffset);
  bodyGroup.add(barBase);

  const redBar = new THREE.Mesh(new THREE.BoxGeometry(0.52, 0.095, 0.2), policeLightRed);
  redBar.position.set(-0.29, barY + 0.035, cabinOffset);
  bodyGroup.add(redBar);

  const blueBar = new THREE.Mesh(new THREE.BoxGeometry(0.52, 0.095, 0.2), policeLightBlue);
  blueBar.position.set(0.29, barY + 0.035, cabinOffset);
  bodyGroup.add(blueBar);

  const bullW = archetype === 'enforcer' ? bodyW * 0.84 : bodyW * 0.68;
  const bullH = archetype === 'enforcer' ? 0.48 : 0.36;
  const bull = new THREE.Mesh(new THREE.BoxGeometry(bullW, bullH, 0.18), darkTrimMat);
  bull.position.set(0, sillY + 0.28, -halfL - 0.12);
  bodyGroup.add(bull);

  return { policeLightRed, policeLightBlue };
}
