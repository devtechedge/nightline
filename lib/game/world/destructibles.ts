import * as THREE from 'three';
import { getGroundHeight, ROAD_GRID_LINES, ROAD_WIDTH } from '@/lib/data/districts';
import { SeededRng } from '@/lib/game/rng';
import type { ParticleSystem } from '@/lib/game/systems/ParticleSystem';
import type { VehiclePhysicsState } from '@/lib/game/types';

export type DestructibleKind = 'cone' | 'hydrant' | 'lamp' | 'bollard';

interface DestructibleSlot {
  kind: DestructibleKind;
  homeX: number;
  homeY: number;
  homeZ: number;
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  vz: number;
  rx: number;
  rz: number;
  vrx: number;
  vrz: number;
  active: boolean;
  hit: boolean;
  respawnTimer: number;
  geyserTimer: number;
}

const _dummy = new THREE.Object3D();

/**
 * Pooled physics-driven destructible street furniture (traffic cones, fire
 * hydrants with erupting water geysers, breakaway bollards, and streetlamps)
 * adding tactile collision juice and property-damage bounty during pursuits.
 */
export class DestructiblesSystem {
  private readonly coneMesh: THREE.InstancedMesh;
  private readonly hydrantMesh: THREE.InstancedMesh;
  private readonly bollardMesh: THREE.InstancedMesh;
  private readonly slots: DestructibleSlot[] = [];
  private readonly cones: DestructibleSlot[] = [];
  private readonly hydrants: DestructibleSlot[] = [];
  private readonly bollards: DestructibleSlot[] = [];
  private readonly disposables: { dispose: () => void }[] = [];
  private readonly rng = new SeededRng(0x5f3759df);
  public totalPropertyDamage = 0;

  constructor(scene: THREE.Scene) {
    // Deterministically scatter props along curbsides away from intersections
    const sideOffset = ROAD_WIDTH * 0.5 + 1.65;
    for (const line of [-240, 0, 240]) {
      for (let z = -420; z <= 420; z += 68) {
        if (ROAD_GRID_LINES.some((cross) => Math.abs(z - cross) < 22)) continue;
        const side = this.rng.next() > 0.5 ? 1 : -1;
        const x = line + side * sideOffset;
        const y = getGroundHeight(x, z);
        const pick = this.rng.next();
        const kind: DestructibleKind = pick < 0.4 ? 'cone' : pick < 0.72 ? 'bollard' : 'hydrant';
        const slot: DestructibleSlot = {
          kind,
          homeX: x,
          homeY: y,
          homeZ: z,
          x,
          y,
          z,
          vx: 0,
          vy: 0,
          vz: 0,
          rx: 0,
          rz: 0,
          vrx: 0,
          vrz: 0,
          active: true,
          hit: false,
          respawnTimer: 0,
          geyserTimer: 0,
        };
        this.slots.push(slot);
        if (kind === 'cone') this.cones.push(slot);
        else if (kind === 'hydrant') this.hydrants.push(slot);
        else this.bollards.push(slot);
      }
    }

    const coneGeo = new THREE.ConeGeometry(0.24, 0.72, 8);
    coneGeo.translate(0, 0.36, 0);
    const coneMat = new THREE.MeshStandardMaterial({ color: 0xf97316, roughness: 0.48, metalness: 0.1 });
    this.coneMesh = new THREE.InstancedMesh(coneGeo, coneMat, Math.max(1, this.cones.length));
    this.coneMesh.frustumCulled = false;

    const hydGeo = new THREE.CylinderGeometry(0.18, 0.24, 0.85, 8);
    hydGeo.translate(0, 0.425, 0);
    const hydMat = new THREE.MeshStandardMaterial({ color: 0xdc2626, roughness: 0.35, metalness: 0.55 });
    this.hydrantMesh = new THREE.InstancedMesh(hydGeo, hydMat, Math.max(1, this.hydrants.length));
    this.hydrantMesh.frustumCulled = false;

    const bolGeo = new THREE.CylinderGeometry(0.11, 0.13, 0.92, 8);
    bolGeo.translate(0, 0.46, 0);
    const bolMat = new THREE.MeshStandardMaterial({ color: 0xfacc15, roughness: 0.4, metalness: 0.6 });
    this.bollardMesh = new THREE.InstancedMesh(bolGeo, bolMat, Math.max(1, this.bollards.length));
    this.bollardMesh.frustumCulled = false;

    this.disposables.push(coneGeo, coneMat, hydGeo, hydMat, bolGeo, bolMat);
    scene.add(this.coneMesh, this.hydrantMesh, this.bollardMesh);
    this.syncMatrices();
  }

  public update(
    dt: number,
    player: VehiclePhysicsState,
    particles: ParticleSystem,
    onSmash?: (kind: DestructibleKind, bounty: number) => void,
  ): void {
    let dirty = false;
    for (let i = 0; i < this.slots.length; i++) {
      const s = this.slots[i];

      if (!s.hit) {
        const dx = s.x - player.x;
        const dz = s.z - player.z;
        if (dx * dx + dz * dz < 2.85 && player.speedKmh > 12) {
          s.hit = true;
          s.respawnTimer = 42;
          const speed = Math.max(8, player.speedMs);
          const dirX = Math.abs(player.vx) + Math.abs(player.vz) > 1 ? player.vx / speed : dx;
          const dirZ = Math.abs(player.vx) + Math.abs(player.vz) > 1 ? player.vz / speed : dz;
          s.vx = dirX * speed * 0.85 + this.rng.signed() * 4;
          s.vy = 4.5 + Math.min(8, speed * 0.25);
          s.vz = dirZ * speed * 0.85 + this.rng.signed() * 4;
          s.vrx = this.rng.signed() * 14;
          s.vrz = this.rng.signed() * 14;
          if (s.kind === 'hydrant') s.geyserTimer = 6.5;

          const bounty = s.kind === 'hydrant' ? 250 : s.kind === 'bollard' ? 120 : 50;
          this.totalPropertyDamage += bounty;
          particles.emitSparks(s.x, s.y + 0.5, s.z, s.kind === 'hydrant' ? 8 : 5, s.kind === 'hydrant' ? 0xbae6fd : 0xfbbf24);
          onSmash?.(s.kind, bounty);
          dirty = true;
        }
      } else {
        s.respawnTimer -= dt;
        if (s.geyserTimer > 0) {
          s.geyserTimer -= dt;
          if (this.rng.next() < dt * 24) {
            particles.spawn(
              s.homeX + this.rng.signed() * 0.25,
              s.homeY + 0.25,
              s.homeZ + this.rng.signed() * 0.25,
              this.rng.signed() * 1.4,
              9.5 + this.rng.next() * 4.5,
              this.rng.signed() * 1.4,
              0.55 + this.rng.next() * 0.35,
              0.65,
              0xdbeafe,
              2.2,
              -14,
            );
          }
        }
        const groundY = getGroundHeight(s.x, s.z);
        if (s.y > groundY || s.vy > 0.1) {
          s.vy -= 22 * dt;
          s.x += s.vx * dt;
          s.y += s.vy * dt;
          s.z += s.vz * dt;
          s.rx += s.vrx * dt;
          s.rz += s.vrz * dt;
          if (s.y <= groundY) {
            s.y = groundY;
            s.vy *= -0.35;
            s.vx *= 0.65;
            s.vz *= 0.65;
            s.vrx *= 0.5;
            s.vrz *= 0.5;
          }
          dirty = true;
        }
        if (s.respawnTimer <= 0 && Math.hypot(s.homeX - player.x, s.homeZ - player.z) > 120) {
          s.hit = false;
          s.x = s.homeX;
          s.y = s.homeY;
          s.z = s.homeZ;
          s.vx = s.vy = s.vz = 0;
          s.rx = s.rz = s.vrx = s.vrz = 0;
          s.geyserTimer = 0;
          dirty = true;
        }
      }
    }

    if (dirty) this.syncMatrices();
  }

  private syncMatrices(): void {
    const apply = (arr: DestructibleSlot[], mesh: THREE.InstancedMesh) => {
      for (let i = 0; i < arr.length; i++) {
        const s = arr[i];
        _dummy.position.set(s.x, s.y, s.z);
        _dummy.rotation.set(s.rx, 0, s.rz);
        _dummy.scale.set(1, 1, 1);
        _dummy.updateMatrix();
        mesh.setMatrixAt(i, _dummy.matrix);
      }
      mesh.instanceMatrix.needsUpdate = true;
    };
    apply(this.cones, this.coneMesh);
    apply(this.hydrants, this.hydrantMesh);
    apply(this.bollards, this.bollardMesh);
  }

  public dispose(): void {
    this.coneMesh.parent?.remove(this.coneMesh);
    this.hydrantMesh.parent?.remove(this.hydrantMesh);
    this.bollardMesh.parent?.remove(this.bollardMesh);
    for (const d of this.disposables) d.dispose();
  }
}
