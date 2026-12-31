import * as THREE from 'three';
import {
  addHeat,
  createInitialPoliceSystem,
  stepPoliceSystem,
  triggerPursuitBreaker,
  type PoliceStepResult,
} from '@/lib/game/police';
import { buildVehicleMesh, disposeObjectTree, type VehicleRig } from '@/lib/game/vehicleMesh';
import { getVehicleSpec } from '@/lib/data/vehicles';
import { createDefaultCustomization } from '@/lib/data/upgrades';
import { getGroundHeight } from '@/lib/data/districts';
import type { ColliderAABB } from '@/lib/game/physics';
import type { DamageAndFxSystem } from '@/lib/game/systems/DamageAndFxSystem';
import type {
  DifficultyLevel,
  MinimapBlip,
  PoliceSystemState,
  VehiclePhysicsState,
  WeatherMode,
} from '@/lib/game/types';

/**
 * Bridges `police.ts` simulation state with 3D cruiser mesh pooling, overhead
 * pursuit chopper + volumetric spotlight cone, and spike-strip telegraph meshes.
 */
export class PursuitDirector {
  public state: PoliceSystemState = createInitialPoliceSystem();
  public spikeWarning = false;

  private readonly scene: THREE.Scene;
  private readonly rigs = new Map<string, VehicleRig>();
  private readonly spikeMeshes = new Map<string, THREE.Group>();
  private readonly roadblockMeshes = new Map<string, { group: THREE.Group; gapBoard: THREE.Mesh; beacons: THREE.MeshBasicMaterial[] }>();
  private readonly chopperGroup: THREE.Group;
  private readonly chopperRotor: THREE.Group;
  private readonly chopperTailRotor: THREE.Mesh;
  private readonly chopperStrobeWhite: THREE.MeshBasicMaterial;
  private readonly chopperSpotlight: THREE.Mesh;
  private readonly chopperConeMat: THREE.MeshBasicMaterial;
  private readonly chopperPoolMat: THREE.MeshBasicMaterial;
  private readonly chopperPool: THREE.Mesh;
  private readonly chopperWashRing: THREE.Mesh;
  private readonly chopperWashMat: THREE.MeshBasicMaterial;
  private readonly spikeBeaconMats = new Map<string, THREE.MeshBasicMaterial[]>();
  private weather: WeatherMode;

  constructor(scene: THREE.Scene, weather: WeatherMode) {
    this.scene = scene;
    this.weather = weather;

    this.chopperGroup = new THREE.Group();
    const hullMat = new THREE.MeshStandardMaterial({ color: 0x0b1220, roughness: 0.28, metalness: 0.82 });
    const stripeMat = new THREE.MeshStandardMaterial({ color: 0xf8fafc, roughness: 0.4, metalness: 0.4 });
    const glassMat = new THREE.MeshStandardMaterial({ color: 0x38bdf8, roughness: 0.08, metalness: 0.9, transparent: true, opacity: 0.62 });
    const skidMat = new THREE.MeshStandardMaterial({ color: 0x334155, roughness: 0.55, metalness: 0.7 });

    // Sculpted fuselage + nose canopy
    const fuselage = new THREE.Mesh(new THREE.BoxGeometry(2.2, 1.45, 4.4), hullMat);
    const nose = new THREE.Mesh(new THREE.BoxGeometry(1.9, 1.05, 1.8), hullMat);
    nose.position.set(0, -0.18, -2.5);
    nose.rotation.x = 0.24;
    const canopy = new THREE.Mesh(new THREE.BoxGeometry(1.95, 0.92, 2.35), glassMat);
    canopy.position.set(0, 0.28, -1.65);
    canopy.rotation.x = 0.28;
    const policeStripe = new THREE.Mesh(new THREE.BoxGeometry(2.26, 0.22, 3.6), stripeMat);
    policeStripe.position.set(0, -0.08, -0.1);

    // Tapered tail boom + vertical stabilizer + horizontal tailplane
    const tail = new THREE.Mesh(new THREE.BoxGeometry(0.55, 0.62, 5.4), hullMat);
    tail.position.set(0, 0.25, 4.4);
    const vFin = new THREE.Mesh(new THREE.BoxGeometry(0.18, 1.75, 1.15), hullMat);
    vFin.position.set(0, 0.85, 6.8);
    vFin.rotation.x = -0.22;
    const hFin = new THREE.Mesh(new THREE.BoxGeometry(2.4, 0.14, 0.68), hullMat);
    hFin.position.set(0, 0.25, 6.2);

    // Twin landing skids & cross-struts
    for (const side of [-1, 1]) {
      const skid = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.08, 4.8, 8), skidMat);
      skid.rotation.x = Math.PI / 2;
      skid.position.set(side * 1.15, -1.2, -0.35);
      this.chopperGroup.add(skid);
      for (const z of [-1.4, 0.85]) {
        const strut = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.06, 0.95, 6), skidMat);
        strut.position.set(side * 0.92, -0.82, z);
        strut.rotation.z = side * -0.45;
        this.chopperGroup.add(strut);
      }
    }

    // Main rotor mast + crossed blades
    this.chopperRotor = new THREE.Group();
    this.chopperRotor.position.set(0, 1.18, -0.2);
    const mast = new THREE.Mesh(new THREE.CylinderGeometry(0.16, 0.22, 0.65, 8), skidMat);
    mast.position.y = -0.2;
    const bladeMat = new THREE.MeshBasicMaterial({ color: 0xcbd5e1 });
    const bladeA = new THREE.Mesh(new THREE.BoxGeometry(11.2, 0.09, 0.36), bladeMat);
    const bladeB = new THREE.Mesh(new THREE.BoxGeometry(0.36, 0.09, 11.2), bladeMat);
    this.chopperRotor.add(mast, bladeA, bladeB);

    // Tail rotor
    this.chopperTailRotor = new THREE.Mesh(new THREE.BoxGeometry(0.08, 2.0, 0.24), bladeMat);
    this.chopperTailRotor.position.set(0.36, 0.95, 6.9);

    // Aviation nav strobes (port red, starboard green, tail white)
    const navRed = new THREE.Mesh(new THREE.SphereGeometry(0.16, 6, 6), new THREE.MeshBasicMaterial({ color: 0xf43f5e }));
    navRed.position.set(-1.3, 0.25, 0.2);
    const navGreen = new THREE.Mesh(new THREE.SphereGeometry(0.16, 6, 6), new THREE.MeshBasicMaterial({ color: 0x22c55e }));
    navGreen.position.set(1.3, 0.25, 0.2);
    this.chopperStrobeWhite = new THREE.MeshBasicMaterial({ color: 0xf8fafc });
    const navTail = new THREE.Mesh(new THREE.SphereGeometry(0.18, 6, 6), this.chopperStrobeWhite);
    navTail.position.set(0, 1.78, 7.0);

    // Gimbal searchlight housing + volumetric beam cone
    const lamp = new THREE.Mesh(new THREE.SphereGeometry(0.28, 8, 8), new THREE.MeshBasicMaterial({ color: 0xe0f2fe }));
    lamp.position.set(0, -0.78, -2.55);
    this.chopperConeMat = new THREE.MeshBasicMaterial({
      color: 0xe0f2fe,
      transparent: true,
      opacity: 0.18,
      side: THREE.DoubleSide,
      depthWrite: false,
    });
    this.chopperSpotlight = new THREE.Mesh(
      new THREE.ConeGeometry(12, 44, 18, 1, true),
      this.chopperConeMat,
    );
    this.chopperSpotlight.position.set(0, -22, -2.8);

    this.chopperGroup.add(
      fuselage,
      nose,
      canopy,
      policeStripe,
      tail,
      vFin,
      hFin,
      this.chopperRotor,
      this.chopperTailRotor,
      navRed,
      navGreen,
      navTail,
      lamp,
      this.chopperSpotlight,
    );
    this.chopperGroup.visible = false;
    this.scene.add(this.chopperGroup);

    this.chopperPoolMat = new THREE.MeshBasicMaterial({
      color: 0xe0f2fe,
      transparent: true,
      opacity: 0.24,
      depthWrite: false,
    });
    this.chopperPool = new THREE.Mesh(new THREE.CircleGeometry(10.5, 24), this.chopperPoolMat);
    this.chopperPool.rotation.x = -Math.PI / 2;
    this.chopperPool.position.y = 0.08;
    this.chopperPool.visible = false;
    this.scene.add(this.chopperPool);

    this.chopperWashMat = new THREE.MeshBasicMaterial({
      color: 0xcbd5e1,
      transparent: true,
      opacity: 0.14,
      depthWrite: false,
    });
    this.chopperWashRing = new THREE.Mesh(new THREE.RingGeometry(4.5, 8.2, 24), this.chopperWashMat);
    this.chopperWashRing.rotation.x = -Math.PI / 2;
    this.chopperWashRing.position.y = 0.12;
    this.chopperWashRing.visible = false;
    this.scene.add(this.chopperWashRing);
  }

  public resetWithHeat(heatDelta: number): void {
    this.state = createInitialPoliceSystem();
    if (heatDelta > 0) addHeat(this.state, heatDelta);
  }

  public addHeat(amount: number): void {
    addHeat(this.state, amount);
  }

  public triggerBreaker(x: number, z: number, radius: number): number {
    return triggerPursuitBreaker(this.state, x, z, radius);
  }

  public applyWeather(weather: WeatherMode, fx: DamageAndFxSystem): void {
    this.weather = weather;
    for (const rig of this.rigs.values()) fx.applyRigLighting(rig, weather);
  }

  public step(
    player: VehiclePhysicsState,
    dt: number,
    difficulty: DifficultyLevel,
    inActiveEvent: boolean,
    inCover: boolean,
    colliders: readonly ColliderAABB[],
    avoidedPoints?: readonly { x: number; z: number; radius?: number }[],
  ): PoliceStepResult {
    const res = stepPoliceSystem(
      this.state,
      player,
      dt,
      difficulty,
      inActiveEvent,
      inCover,
      colliders,
      undefined,
      avoidedPoints,
    );
    this.spikeWarning = res.spikeWarning;
    return res;
  }

  public syncVisuals(playerX: number, playerZ: number, fx: DamageAndFxSystem, elapsedSec: number): void {
    const aliveIds = new Set(this.state.units.map((u) => u.id));
    for (const [id, rig] of this.rigs.entries()) {
      if (!aliveIds.has(id)) {
        this.scene.remove(rig.root);
        rig.dispose();
        this.rigs.delete(id);
      }
    }

    for (const u of this.state.units) {
      let rig = this.rigs.get(u.id);
      if (!rig) {
        const baseSpec = getVehicleSpec(
          u.archetype === 'phantom' ? 'valk-s1' : u.archetype === 'enforcer' ? 'ironclad-gt' : 'nord-gt9',
        );
        rig = buildVehicleMesh(baseSpec, createDefaultCustomization(baseSpec), {
          isPolice: true,
          policeArchetype: u.archetype === 'chopper' ? 'interceptor' : u.archetype,
        });
        fx.applyRigLighting(rig, this.weather);
        this.scene.add(rig.root);
        this.rigs.set(u.id, rig);
      }
      rig.root.position.set(u.x, getGroundHeight(u.x, u.z), u.z);
      rig.root.rotation.y = u.heading;
      const disabled = (u.disabledTimer ?? 0) > 0;
      const redOn = !disabled && Math.sin(u.sirenPhase) > 0;
      if (rig.policeLightRed) rig.policeLightRed.emissiveIntensity = redOn ? 6.8 : 0.35;
      if (rig.policeLightBlue) rig.policeLightBlue.emissiveIntensity = !disabled && !redOn ? 6.8 : 0.35;
    }

    if (this.state.chopperActive) {
      const cx = this.state.chopperX ?? playerX;
      const cz = this.state.chopperZ ?? playerZ;
      const ch = this.state.chopperHeading ?? 0;
      const searching =
        this.state.overallState === 'search' ||
        this.state.overallState === 'lost' ||
        this.state.overallState === 'cooldown';
      const bob = Math.sin(elapsedSec * 2.2) * 0.65;
      this.chopperGroup.visible = true;
      this.chopperGroup.position.set(cx, 38 + bob, cz);
      this.chopperGroup.rotation.y = ch;
      this.chopperGroup.rotation.x = -0.11; // subtle forward flight pitch
      this.chopperRotor.rotation.y += 0.58;
      this.chopperTailRotor.rotation.x += 0.92;
      this.chopperStrobeWhite.color.setHex(Math.sin(elapsedSec * 12) > 0.65 ? 0xffffff : 0x334155);
      this.chopperConeMat.opacity = searching ? 0.08 : 0.19;
      this.chopperSpotlight.rotation.z = searching ? Math.sin(elapsedSec * 1.4) * 0.18 : 0;

      const gy = getGroundHeight(cx, cz);
      this.chopperPool.visible = true;
      const sweepOffset = searching ? Math.sin(elapsedSec * 1.4) * 6 : 0;
      const poolX = cx - Math.sin(ch) * 2.4 + Math.cos(ch) * sweepOffset;
      const poolZ = cz - Math.cos(ch) * 2.4 - Math.sin(ch) * sweepOffset;
      this.chopperPool.position.set(poolX, Math.max(gy, getGroundHeight(poolX, poolZ)) + 0.08, poolZ);
      this.chopperPoolMat.opacity = searching ? 0.09 : 0.24;

      const washPulse = (elapsedSec * 1.8) % 1;
      this.chopperWashRing.visible = true;
      this.chopperWashRing.position.set(cx, gy + 0.12, cz);
      const washScale = 0.75 + washPulse * 0.95;
      this.chopperWashRing.scale.set(washScale, washScale, 1);
      this.chopperWashMat.opacity = (1 - washPulse) * (this.weather === 'light-rain' || this.weather === 'heavy-rain' ? 0.22 : 0.1);
    } else {
      this.chopperGroup.visible = false;
      this.chopperPool.visible = false;
      this.chopperWashRing.visible = false;
    }

    const activeStrips = this.state.spikeStrips ?? [];
    const stripIds = new Set(activeStrips.map((s) => s.id));
    for (const [id, mesh] of this.spikeMeshes.entries()) {
      if (!stripIds.has(id)) {
        this.scene.remove(mesh);
        disposeObjectTree(mesh);
        this.spikeMeshes.delete(id);
        this.spikeBeaconMats.delete(id);
      }
    }
    const beaconPulse = Math.sin(elapsedSec * 14) > 0;
    for (const st of activeStrips) {
      let g = this.spikeMeshes.get(st.id);
      if (!g) {
        g = new THREE.Group();
        const bar = new THREE.Mesh(
          new THREE.BoxGeometry(st.width, 0.24, 0.72),
          new THREE.MeshBasicMaterial({ color: 0xf43f5e }),
        );
        bar.position.y = 0.14;
        g.add(bar);

        const beaconMats: THREE.MeshBasicMaterial[] = [];
        for (const side of [-1, 1]) {
          const mat = new THREE.MeshBasicMaterial({ color: 0xfbbf24 });
          const beacon = new THREE.Mesh(new THREE.SphereGeometry(0.32, 8, 8), mat);
          beacon.position.set(side * (st.width * 0.5 + 0.45), 0.48, 0);
          g.add(beacon);
          beaconMats.push(mat);
        }
        this.spikeBeaconMats.set(st.id, beaconMats);
        this.scene.add(g);
        this.spikeMeshes.set(st.id, g);
      }
      g.position.set(st.x, getGroundHeight(st.x, st.z), st.z);
      g.rotation.y = st.heading;
      g.visible = st.active;
      const mats = this.spikeBeaconMats.get(st.id);
      if (mats) {
        mats[0].color.setHex(beaconPulse ? 0xfbbf24 : 0xf43f5e);
        mats[1].color.setHex(beaconPulse ? 0xf43f5e : 0xfbbf24);
      }
    }

    // Physical Heat 3+ Roadblock meshes (angled cruiser silhouettes + hazard cones + smashable plywood gap)
    const activeBlocks = this.state.roadblocks ?? [];
    const rbIds = new Set(activeBlocks.map((b) => b.id));
    for (const [id, entry] of this.roadblockMeshes.entries()) {
      if (!rbIds.has(id)) {
        this.scene.remove(entry.group);
        disposeObjectTree(entry.group);
        this.roadblockMeshes.delete(id);
      }
    }
    for (const rb of activeBlocks) {
      let entry = this.roadblockMeshes.get(rb.id);
      if (!entry) {
        const g = new THREE.Group();
        const cruiserMat = new THREE.MeshStandardMaterial({ color: 0x0f172a, roughness: 0.35, metalness: 0.72 });
        const stripeMat = new THREE.MeshBasicMaterial({ color: 0xfbbf24 });
        const beacons: THREE.MeshBasicMaterial[] = [];

        // Left & right angled cruiser blocks flanking the smashable center gap
        for (const side of [-1, 1]) {
          const offsetX = rb.gapOffset + side * (rb.gapWidth * 0.5 + 3.2);
          const body = new THREE.Mesh(new THREE.BoxGeometry(4.8, 1.35, 2.05), cruiserMat);
          body.position.set(offsetX, 0.75, 0);
          body.rotation.y = side * 0.22;
          const roof = new THREE.Mesh(new THREE.BoxGeometry(2.3, 0.55, 1.75), cruiserMat);
          roof.position.set(offsetX, 1.65, 0);
          roof.rotation.y = side * 0.22;
          const bMat = new THREE.MeshBasicMaterial({ color: side < 0 ? 0xf43f5e : 0x38bdf8 });
          const light = new THREE.Mesh(new THREE.BoxGeometry(1.1, 0.22, 0.36), bMat);
          light.position.set(offsetX, 2.02, 0);
          light.rotation.y = side * 0.22;
          beacons.push(bMat);
          g.add(body, roof, light);
        }

        // Smashable plywood/hazard barricade across the gap
        const gapBoard = new THREE.Mesh(
          new THREE.BoxGeometry(rb.gapWidth - 0.5, 1.15, 0.32),
          new THREE.MeshStandardMaterial({ color: 0xf97316, roughness: 0.65, metalness: 0.15 }),
        );
        gapBoard.position.set(rb.gapOffset, 0.62, 0);
        const coneGeo = new THREE.ConeGeometry(0.28, 0.75, 8);
        for (let k = -2; k <= 2; k += 2) {
          const cone = new THREE.Mesh(coneGeo, stripeMat);
          cone.position.set(rb.gapOffset + k * 1.1, 0.38, 1.25);
          g.add(cone);
        }
        g.add(gapBoard);
        this.scene.add(g);
        entry = { group: g, gapBoard, beacons };
        this.roadblockMeshes.set(rb.id, entry);
      }
      entry.group.position.set(rb.x, getGroundHeight(rb.x, rb.z), rb.z);
      entry.group.rotation.y = rb.heading;
      entry.group.visible = rb.active;
      entry.gapBoard.visible = !rb.smashed;
      if (entry.beacons.length >= 2) {
        entry.beacons[0].color.setHex(beaconPulse ? 0xf43f5e : 0x3b82f6);
        entry.beacons[1].color.setHex(beaconPulse ? 0x3b82f6 : 0xf43f5e);
      }
    }
  }

  public appendMinimapBlips(blips: MinimapBlip[]): void {
    for (const u of this.state.units) {
      blips.push({
        x: u.x,
        z: u.z,
        type: 'police',
        color: this.state.heatLevel > 0 ? '#f43f5e' : '#38bdf8',
      });
    }
    if (this.state.chopperActive) {
      blips.push({ x: this.state.chopperX ?? 0, z: this.state.chopperZ ?? 0, type: 'chopper', color: '#fbbf24' });
    }
    for (const st of this.state.spikeStrips ?? []) {
      if (st.active) blips.push({ x: st.x, z: st.z, type: 'spike', color: '#f43f5e' });
    }
  }

  public dispose(): void {
    for (const rig of this.rigs.values()) {
      this.scene.remove(rig.root);
      rig.dispose();
    }
    this.rigs.clear();
    for (const g of this.spikeMeshes.values()) {
      this.scene.remove(g);
      disposeObjectTree(g);
    }
    this.spikeMeshes.clear();
    for (const entry of this.roadblockMeshes.values()) {
      this.scene.remove(entry.group);
      disposeObjectTree(entry.group);
    }
    this.roadblockMeshes.clear();
    this.spikeBeaconMats.clear();
    this.scene.remove(this.chopperGroup);
    disposeObjectTree(this.chopperGroup);
    this.scene.remove(this.chopperPool);
    disposeObjectTree(this.chopperPool);
    this.scene.remove(this.chopperWashRing);
    disposeObjectTree(this.chopperWashRing);
  }
}
