import * as THREE from 'three';
import { buildVehicleMesh, VehicleRig } from '@/lib/game/vehicleMesh';
import { createDefaultCustomization } from '@/lib/data/upgrades';
import { VEHICLES } from '@/lib/data/vehicles';
import { getGroundHeight, ROAD_GRID_LINES, WORLD_HALF_SIZE } from '@/lib/data/districts';
import type { VehiclePhysicsState, WeatherMode } from '@/lib/game/types';

export interface TrafficCar {
  rig: VehicleRig;
  kind: 'sedan' | 'taxi' | 'van' | 'suv';
  axis: 'x' | 'z';
  laneCoord: number;
  pos: number;
  dir: 1 | -1;
  baseSpeed: number;
  currentSpeed: number;
  braking: boolean;
  swerveOffset: number;
  nearMissCooldown: number;
  x: number;
  z: number;
  heading: number;
}

export interface TrafficUpdateResult {
  collided: boolean;
  impactSpeed: number;
  nearMiss: boolean;
  nearestPos: { x: number; z: number; speedKmh: number } | null;
}

/**
 * Pure helper determining whether a civilian car on `axis` traveling in `dir`
 * should decelerate for the current intersection signal phase.
 */
export function shouldStopForTrafficSignal(
  axis: 'x' | 'z',
  pos: number,
  dir: 1 | -1,
  signalPhase?: number,
): boolean {
  if (signalPhase === undefined) return false;
  // Phase 0: NS green / EW red; 1: NS amber / EW red; 2: NS red / EW green; 3: NS red / EW amber
  const hasRed = axis === 'z' ? signalPhase === 2 || signalPhase === 3 : signalPhase === 0 || signalPhase === 1;
  if (!hasRed) return false;
  for (let g = 0; g < ROAD_GRID_LINES.length; g++) {
    const line = ROAD_GRID_LINES[g];
    const distToStop = (line - pos) * dir;
    if (distToStop > 11 && distToStop < 29) return true;
  }
  return false;
}

/**
 * Lane-graph civilian traffic manager with intersection yielding, emergency
 * swerving away from oncoming player vehicles, brake light indicators, and
 * near-miss bonus detection.
 */
export class TrafficSystem {
  public readonly cars: TrafficCar[] = [];
  private readonly parkedRigs: VehicleRig[] = [];
  private readonly scene: THREE.Scene;

  constructor(scene: THREE.Scene, count = 26) {
    this.scene = scene;
    const paintConfigs: { color: string; accent: string; plate: string; finish: 'metallic' | 'gloss' | 'pearlescent' }[] = [
      { color: '#dc2626', accent: '#f8fafc', plate: 'VSP-104', finish: 'gloss' },
      { color: '#f8fafc', accent: '#0ea5e9', plate: 'CAL-882', finish: 'pearlescent' },
      { color: '#2563eb', accent: '#e2e8f0', plate: 'MRD-512', finish: 'metallic' },
      { color: '#facc15', accent: '#0f172a', plate: 'TAX-209', finish: 'gloss' },
      { color: '#10b981', accent: '#0f172a', plate: 'BAY-441', finish: 'metallic' },
      { color: '#ea580c', accent: '#1e293b', plate: 'APX-773', finish: 'gloss' },
      { color: '#cbd5e1', accent: '#334155', plate: 'GLX-318', finish: 'metallic' },
      { color: '#0f172a', accent: '#f59e0b', plate: 'SLV-990', finish: 'metallic' },
    ];
    const trafficSpecs = [VEHICLES[0], VEHICLES[1], VEHICLES[2], VEHICLES[3], VEHICLES[4], VEHICLES[5]];
    const kinds: TrafficCar['kind'][] = ['sedan', 'taxi', 'van', 'suv'];

    for (let i = 0; i < count; i++) {
      const kind = i % 5 === 1 ? 'taxi' : i % 7 === 2 ? 'van' : kinds[i % kinds.length];
      const spec = trafficSpecs[i % trafficSpecs.length];
      const pc = kind === 'taxi' ? { color: '#facc15', accent: '#0f172a', plate: `TX-${100 + i}`, finish: 'gloss' as const } : paintConfigs[i % paintConfigs.length];
      const custom = createDefaultCustomization(spec);
      custom.paintColor = kind === 'van' ? '#e2e8f0' : pc.color;
      custom.paintAccent = pc.accent;
      custom.paintFinish = pc.finish;
      custom.licensePlate = pc.plate;
      custom.neonEnabled = false;
      custom.rims = i % 4;
      custom.spoiler = kind === 'sedan' && i % 3 === 0 ? 1 : 0;
      const rig = buildVehicleMesh(spec, custom);

      // Distinct civilian silhouette add-ons
      if (kind === 'taxi') {
        const sign = new THREE.Mesh(
          new THREE.BoxGeometry(0.66, 0.2, 0.28),
          new THREE.MeshBasicMaterial({ color: 0xfef08a }),
        );
        sign.position.set(0, spec.geometry.height + 0.14, 0);
        rig.bodyGroup.add(sign);
      } else if (kind === 'van') {
        const cargo = new THREE.Mesh(
          new THREE.BoxGeometry(spec.geometry.width * 0.94, 0.85, spec.geometry.length * 0.62),
          new THREE.MeshStandardMaterial({ color: 0xf1f5f9, roughness: 0.55, metalness: 0.25 }),
        );
        cargo.position.set(0, spec.geometry.height + 0.12, 0.45);
        rig.bodyGroup.add(cargo);
      } else if (kind === 'suv') {
        const rack = new THREE.Mesh(
          new THREE.BoxGeometry(spec.geometry.width * 0.72, 0.34, spec.geometry.length * 0.48),
          new THREE.MeshStandardMaterial({ color: pc.color, roughness: 0.35, metalness: 0.55 }),
        );
        rack.position.set(0, spec.geometry.height + 0.08, 0.2);
        rig.bodyGroup.add(rack);
      }

      const axis: 'x' | 'z' = i % 2 === 0 ? 'z' : 'x';
      const line = i < 4 ? 0 : ROAD_GRID_LINES[i % ROAD_GRID_LINES.length];
      const dir: 1 | -1 = i % 4 < 2 ? 1 : -1;
      const pos = i < 4 ? -125 + i * 38 : ((i * 137) % 920) - 460;
      const baseSpeed = kind === 'van' ? 9.5 + (i % 3) * 1.4 : 11.5 + (i % 5) * 2.4;
      this.scene.add(rig.root);
      this.cars.push({
        rig,
        kind,
        axis,
        laneCoord: line + (dir === 1 ? 5.2 : -5.2),
        pos,
        dir,
        baseSpeed,
        currentSpeed: baseSpeed,
        braking: false,
        swerveOffset: 0,
        nearMissCooldown: 0,
        x: axis === 'z' ? line + (dir === 1 ? 5.2 : -5.2) : pos,
        z: axis === 'z' ? pos : line + (dir === 1 ? 5.2 : -5.2),
        heading: axis === 'z' ? (dir === 1 ? Math.PI : 0) : dir === 1 ? -Math.PI / 2 : Math.PI / 2,
      });
    }

    // Curbside parked cars along central avenues for lived-in street density
    const parkedSpots: [number, number, number][] = [
      [-10.4, -145, 0],
      [10.4, -195, Math.PI],
      [-10.4, 85, 0],
      [10.4, 155, Math.PI],
      [-145, -10.4, Math.PI / 2],
      [145, 10.4, -Math.PI / 2],
    ];
    for (let p = 0; p < parkedSpots.length; p++) {
      const [px, pz, ph] = parkedSpots[p];
      const spec = trafficSpecs[p % trafficSpecs.length];
      const custom = createDefaultCustomization(spec);
      const pc = paintConfigs[(p + 3) % paintConfigs.length];
      custom.paintColor = pc.color;
      custom.paintAccent = pc.accent;
      custom.neonEnabled = false;
      custom.spoiler = 0;
      const rig = buildVehicleMesh(spec, custom);
      rig.root.position.set(px, getGroundHeight(px, pz), pz);
      rig.root.rotation.y = ph;
      this.scene.add(rig.root);
      this.parkedRigs.push(rig);
    }
  }

  public applyWeather(weather: WeatherMode): void {
    const isDay = weather === 'day';
    const isSunset = weather === 'sunset';
    const headIntensity = isDay ? 0.38 : isSunset ? 1.35 : 3.6;
    for (const tc of this.cars) {
      if (tc.rig.headlightPool) tc.rig.headlightPool.visible = !isDay;
      for (const hm of tc.rig.headlightMats) hm.emissiveIntensity = headIntensity;
    }
  }

  public update(
    dt: number,
    player: VehiclePhysicsState,
    isDriving: boolean,
    signalPhase?: number,
    yieldActive = false,
  ): TrafficUpdateResult {
    let collided = false;
    let impactSpeed = 0;
    let nearMiss = false;
    let nearestDist = 9999;
    let nearestPos: TrafficUpdateResult['nearestPos'] = null;

    for (let i = 0; i < this.cars.length; i++) {
      const tc = this.cars[i];
      if (tc.nearMissCooldown > 0) tc.nearMissCooldown -= dt;

      let targetSpeed = tc.baseSpeed;
      let shouldBrake = false;

      // Obey intersection traffic signals smoothly
      if (shouldStopForTrafficSignal(tc.axis, tc.pos, tc.dir, signalPhase)) {
        targetSpeed = 0;
        shouldBrake = true;
      }

      // Car-to-car following distance & braking queues in the same lane
      for (let j = 0; j < this.cars.length; j++) {
        if (i === j) continue;
        const other = this.cars[j];
        if (other.axis !== tc.axis || other.dir !== tc.dir) continue;
        if (Math.abs(other.laneCoord - tc.laneCoord) > 2.2) continue;
        const gap = (other.pos - tc.pos) * tc.dir;
        if (gap > 0 && gap < 11.5) {
          targetSpeed = Math.min(targetSpeed, 0);
          shouldBrake = true;
          break;
        } else if (gap > 0 && gap < 21) {
          targetSpeed = Math.min(targetSpeed, other.currentSpeed * 0.85);
          if (other.braking) shouldBrake = true;
        }
      }

      // Intersection yielding: softly slow when approaching a crossing occupied by perpendicular traffic
      if (!shouldBrake) {
        for (let g = 0; g < ROAD_GRID_LINES.length; g++) {
          const line = ROAD_GRID_LINES[g];
          const distToInt = (line - tc.pos) * tc.dir;
          if (distToInt > 8 && distToInt < 24) {
            for (let j = 0; j < this.cars.length; j++) {
              if (i === j) continue;
              const other = this.cars[j];
              if (other.axis === tc.axis) continue;
              if (Math.hypot(other.x - tc.x, other.z - tc.z) < 22) {
                targetSpeed = tc.baseSpeed * 0.32;
                shouldBrake = true;
                break;
              }
            }
          }
        }
      }

      // Emergency swerve & siren/horn pull-over yielding
      let targetSwerve = 0;
      if (isDriving) {
        const dx = player.x - tc.x;
        const dz = player.z - tc.z;
        const dist = Math.hypot(dx, dz);
        if (dist < 28 && player.speedKmh > 65) {
          shouldBrake = true;
          const lateral = tc.axis === 'z' ? Math.sign(dx) : Math.sign(dz);
          targetSwerve = -lateral * 1.45;
        } else if (yieldActive && dist < 44) {
          targetSpeed = Math.min(targetSpeed, tc.baseSpeed * 0.38);
          targetSwerve = tc.dir * 1.65;
          shouldBrake = true;
        }
        if (dist < nearestDist) {
          nearestDist = dist;
          nearestPos = { x: tc.x, z: tc.z, speedKmh: tc.currentSpeed * 3.6 };
        }
      }

      tc.swerveOffset = THREE.MathUtils.lerp(tc.swerveOffset, targetSwerve, 1 - Math.exp(-5 * dt));
      tc.currentSpeed = THREE.MathUtils.lerp(tc.currentSpeed, targetSpeed, 1 - Math.exp(-4.5 * dt));
      tc.braking = shouldBrake;
      tc.pos += tc.dir * tc.currentSpeed * dt;
      if (tc.pos > WORLD_HALF_SIZE - 30) tc.pos = -WORLD_HALF_SIZE + 30;
      if (tc.pos < -WORLD_HALF_SIZE + 30) tc.pos = WORLD_HALF_SIZE - 30;

      const x = tc.axis === 'z' ? tc.laneCoord + tc.swerveOffset : tc.pos;
      const z = tc.axis === 'z' ? tc.pos : tc.laneCoord + tc.swerveOffset;
      const heading =
        tc.axis === 'z'
          ? tc.dir === 1
            ? Math.PI
            : 0
          : tc.dir === 1
            ? -Math.PI / 2
            : Math.PI / 2;

      tc.x = x;
      tc.z = z;
      tc.heading = heading;
      tc.rig.root.position.set(x, getGroundHeight(x, z), z);
      tc.rig.root.rotation.y = heading;

      if (tc.rig.setLod) {
        const dPlayer = Math.hypot(player.x - x, player.z - z);
        tc.rig.setLod(dPlayer > 175 ? 2 : dPlayer > 95 ? 1 : 0);
      }

      for (const bm of tc.rig.brakeLightMats) {
        bm.emissiveIntensity = tc.braking ? 5.0 : 1.5;
      }

      if (isDriving) {
        const dx = player.x - x;
        const dz = player.z - z;
        const dist = Math.hypot(dx, dz);
        const hitRadius = 3.25;
        if (dist < hitRadius) {
          const nx = dx / Math.max(0.1, dist);
          const nz = dz / Math.max(0.1, dist);
          const overlap = hitRadius - dist;
          player.x += nx * overlap;
          player.z += nz * overlap;
          const relSpeed = Math.max(6, player.speedMs * 0.48);
          player.vx += nx * Math.min(14, relSpeed);
          player.vz += nz * Math.min(14, relSpeed);
          collided = true;
          impactSpeed = Math.max(impactSpeed, relSpeed * 1.4);
          tc.nearMissCooldown = 2.0;
        } else if (dist < 5.6 && player.speedKmh > 105 && tc.nearMissCooldown <= 0) {
          tc.nearMissCooldown = 2.5;
          nearMiss = true;
        }
      }
    }

    return { collided, impactSpeed, nearMiss, nearestPos };
  }

  public dispose(): void {
    for (const tc of this.cars) {
      this.scene.remove(tc.rig.root);
      tc.rig.dispose();
    }
    this.cars.length = 0;
    for (const rig of this.parkedRigs) {
      this.scene.remove(rig.root);
      rig.dispose();
    }
    this.parkedRigs.length = 0;
  }
}
