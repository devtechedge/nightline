import * as THREE from 'three';
import { createGarageFloorTexture } from '@/lib/game/textures';
import { buildVehicleMesh, disposeObjectTree, type VehicleRig } from '@/lib/game/vehicleMesh';
import type { VehicleCustomization, VehicleSpec } from '@/lib/game/types';

/**
 * Isolated turntable showroom stage for vehicle customization and preview.
 */
export class GarageShowroom {
  public readonly group = new THREE.Group();
  private readonly carAnchor = new THREE.Group();
  private readonly floorTex: THREE.CanvasTexture;
  private rig: VehicleRig | null = null;

  constructor(scene: THREE.Scene) {
    this.group.position.set(0, 260, 0);
    this.group.visible = false;

    this.floorTex = createGarageFloorTexture();
    const floor = new THREE.Mesh(
      new THREE.PlaneGeometry(54, 54),
      new THREE.MeshStandardMaterial({
        color: 0x8d99ae,
        map: this.floorTex,
        roughness: 0.32,
        metalness: 0.24,
        envMapIntensity: 0.55,
      }),
    );
    floor.rotation.x = -Math.PI / 2;
    this.group.add(floor);

    const plinth = new THREE.Mesh(
      new THREE.CylinderGeometry(4.15, 4.5, 0.28, 48),
      new THREE.MeshStandardMaterial({ color: 0x1e2633, roughness: 0.28, metalness: 0.62, envMapIntensity: 0.65 }),
    );
    plinth.position.y = 0.14;
    this.group.add(plinth);

    const ring = new THREE.Mesh(
      new THREE.TorusGeometry(4.28, 0.042, 8, 64),
      new THREE.MeshBasicMaterial({ color: 0x38bdf8 }),
    );
    ring.rotation.x = Math.PI / 2;
    ring.position.y = 0.26;
    this.group.add(ring);

    const frameMat = new THREE.MeshStandardMaterial({ color: 0x293241, roughness: 0.45, metalness: 0.85 });
    const softboxMat = new THREE.MeshBasicMaterial({ color: 0xf8fafc });
    for (const bx of [-2.8, 0, 2.8]) {
      const panel = new THREE.Mesh(new THREE.BoxGeometry(1.05, 0.1, 7.6), softboxMat);
      panel.position.set(bx, 5.2, 0);
      this.group.add(panel);
      const housing = new THREE.Mesh(new THREE.BoxGeometry(1.24, 0.2, 7.9), frameMat);
      housing.position.set(bx, 5.36, 0);
      this.group.add(housing);
    }
    for (const bz of [-3.4, 3.4]) {
      const truss = new THREE.Mesh(new THREE.BoxGeometry(9.6, 0.24, 0.28), frameMat);
      truss.position.set(0, 5.45, bz);
      this.group.add(truss);
    }

    const wall = new THREE.Mesh(
      new THREE.CylinderGeometry(16, 16, 10, 40, 1, true),
      new THREE.MeshStandardMaterial({ color: 0x334155, roughness: 0.72, metalness: 0.18, side: THREE.BackSide }),
    );
    wall.position.y = 5.0;
    this.group.add(wall);

    const ribGeo = new THREE.BoxGeometry(0.55, 9.6, 0.72);
    const ribMat = new THREE.MeshStandardMaterial({ color: 0x3b485e, roughness: 0.48, metalness: 0.6 });
    const accentGeo = new THREE.BoxGeometry(0.08, 4.8, 0.08);
    const accentCyan = new THREE.MeshBasicMaterial({ color: 0x38bdf8 });
    const accentAmber = new THREE.MeshBasicMaterial({ color: 0xf59e0b });
    for (let i = 0; i < 16; i++) {
      const a = (i / 16) * Math.PI * 2;
      const rib = new THREE.Mesh(ribGeo, ribMat);
      rib.position.set(Math.sin(a) * 15.1, 4.8, Math.cos(a) * 15.1);
      rib.rotation.y = a;
      this.group.add(rib);
      if (i % 2 === 0) {
        const strip = new THREE.Mesh(accentGeo, i % 4 === 0 ? accentCyan : accentAmber);
        strip.position.set(Math.sin(a) * 14.7, 2.8, Math.cos(a) * 14.7);
        strip.rotation.y = a;
        this.group.add(strip);
      }
    }

    const studioSpot = new THREE.PointLight(0xffffff, 7.5, 36);
    studioSpot.position.set(0, 4.9, 0.6);
    const studioRim = new THREE.PointLight(0xffcf87, 5.2, 34);
    studioRim.position.set(-7.5, 2.8, -6.5);
    const studioFill = new THREE.PointLight(0x93c5fd, 4.8, 34);
    studioFill.position.set(8.0, 2.8, 6.2);
    const studioBack = new THREE.PointLight(0xe2e8f0, 4.2, 32);
    studioBack.position.set(0, 2.8, -10.5);
    this.group.add(studioSpot, studioRim, studioFill, studioBack);

    this.carAnchor.position.y = 0.28;
    this.group.add(this.carAnchor);
    scene.add(this.group);
  }

  public setVisible(visible: boolean): void {
    this.group.visible = visible;
  }

  public showVehicle(spec: VehicleSpec, custom: VehicleCustomization): void {
    if (this.rig) {
      this.carAnchor.remove(this.rig.root);
      this.rig.dispose();
    }
    this.rig = buildVehicleMesh(spec, custom, { hideBeams: true });
    for (const hm of this.rig.headlightMats) hm.emissiveIntensity = 0.95;
    this.carAnchor.add(this.rig.root);
  }

  public dispose(): void {
    if (this.rig) {
      this.carAnchor.remove(this.rig.root);
      this.rig.dispose();
      this.rig = null;
    }
    this.group.parent?.remove(this.group);
    disposeObjectTree(this.group);
    this.floorTex.dispose();
  }
}
