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
  private readonly chopperGroup: THREE.Group;
  private readonly chopperRotor: THREE.Mesh;
  private readonly chopperConeMat: THREE.MeshBasicMaterial;
  private readonly chopperPoolMat: THREE.MeshBasicMaterial;
  private readonly chopperPool: THREE.Mesh;
  private readonly spikeBeaconMats = new Map<string, THREE.MeshBasicMaterial[]>();
  private weather: WeatherMode;

  constructor(scene: THREE.Scene, weather: WeatherMode) {
    this.scene = scene;
    this.weather = weather;

    this.chopperGroup = new THREE.Group();
    const hull = new THREE.Mesh(
      new THREE.BoxGeometry(2.4, 1.5, 5.2),
      new THREE.MeshStandardMaterial({ color: 0x0f172a, roughness: 0.35, metalness: 0.75 }),
    );
    const tail = new THREE.Mesh(
      new THREE.BoxGeometry(0.55, 0.65, 5.5),
      new THREE.MeshStandardMaterial({ color: 0x1e293b, roughness: 0.4, metalness: 0.7 }),
    );
    tail.position.set(0, 0.2, 4.8);
    this.chopperRotor = new THREE.Mesh(
      new THREE.BoxGeometry(9.5, 0.12, 0.42),
      new THREE.MeshBasicMaterial({ color: 0x94a3b8 }),
    );
    this.chopperRotor.position.set(0, 1.15, 0);
    this.chopperConeMat = new THREE.MeshBasicMaterial({
      color: 0xe0f2fe,
      transparent: true,
      opacity: 0.18,
      side: THREE.DoubleSide,
      depthWrite: false,
    });
    const spotlightCone = new THREE.Mesh(
      new THREE.ConeGeometry(12, 44, 16, 1, true),
      this.chopperConeMat,
    );
    spotlightCone.position.set(0, -22, -2);
    this.chopperGroup.add(hull, tail, this.chopperRotor, spotlightCone);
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
  ): PoliceStepResult {
    const res = stepPoliceSystem(this.state, player, dt, difficulty, inActiveEvent, inCover, colliders);
    this.spikeWarning = res.spikeWarning;
    return res;
  }

  public syncVisuals(playerX: number, playerZ: number, fx: DamageAndFxSystem): void {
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
      rig.root.position.set(u.x, 0, u.z);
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
      this.chopperGroup.visible = true;
      this.chopperGroup.position.set(cx, 38, cz);
      this.chopperGroup.rotation.y = ch;
      this.chopperRotor.rotation.y += 0.45;
      this.chopperConeMat.opacity = searching ? 0.08 : 0.18;
      this.chopperPool.visible = true;
      this.chopperPool.position.set(cx - Math.sin(ch) * 2, 0.08, cz - Math.cos(ch) * 2);
      this.chopperPoolMat.opacity = searching ? 0.09 : 0.24;
    } else {
      this.chopperGroup.visible = false;
      this.chopperPool.visible = false;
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
    const beaconPulse = Math.sin(performance.now() * 0.014) > 0;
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
      g.position.set(st.x, 0, st.z);
      g.rotation.y = st.heading;
      g.visible = st.active;
      const mats = this.spikeBeaconMats.get(st.id);
      if (mats) {
        mats[0].color.setHex(beaconPulse ? 0xfbbf24 : 0xf43f5e);
        mats[1].color.setHex(beaconPulse ? 0xf43f5e : 0xfbbf24);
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
    this.spikeBeaconMats.clear();
    this.scene.remove(this.chopperGroup);
    disposeObjectTree(this.chopperGroup);
    this.scene.remove(this.chopperPool);
    disposeObjectTree(this.chopperPool);
  }
}
