import * as THREE from 'three';
import { createSmokePuffTexture } from '@/lib/game/textures';
import { SeededRng } from '@/lib/game/rng';
import type { WeatherMode } from '@/lib/game/types';

interface ParticleSlot {
  active: boolean;
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  vz: number;
  life: number;
  maxLife: number;
  size: number;
  grow: number;
  gravity: number;
  colorHex: number;
}

const _dummy = new THREE.Object3D();
const _color = new THREE.Color();

/**
 * Pooled InstancedMesh particle system for tire smoke, wet road spray, gravel
 * dust, collision sparks, exhaust backfires, nitrous plumes, debris, and rain.
 */
export class ParticleSystem {
  public readonly particleMesh: THREE.InstancedMesh;
  public readonly rainMesh: THREE.InstancedMesh;
  private readonly smokeTex: THREE.CanvasTexture;
  private readonly particles: ParticleSlot[];
  private readonly rainDrops: { x: number; y: number; z: number; s: number }[];
  private readonly rng = new SeededRng(0x6c42b9d1);
  private cursor = 0;

  constructor(scene: THREE.Scene, particleCount = 340, rainCount = 380) {
    this.smokeTex = createSmokePuffTexture();
    const pGeo = new THREE.PlaneGeometry(1, 1);
    const pMat = new THREE.MeshBasicMaterial({
      color: 0xffffff,
      map: this.smokeTex,
      transparent: true,
      opacity: 0.56,
      depthWrite: false,
    });
    this.particleMesh = new THREE.InstancedMesh(pGeo, pMat, particleCount);
    this.particleMesh.frustumCulled = false;
    this.particles = Array.from({ length: particleCount }, () => ({
      active: false,
      x: 0,
      y: -999,
      z: 0,
      vx: 0,
      vy: 0,
      vz: 0,
      life: 0,
      maxLife: 1,
      size: 0.1,
      grow: 1.4,
      gravity: 0,
      colorHex: 0xffffff,
    }));
    scene.add(this.particleMesh);

    const rGeo = new THREE.BoxGeometry(0.05, 1.95, 0.05);
    const rMat = new THREE.MeshBasicMaterial({
      color: 0xbae6fd,
      transparent: true,
      opacity: 0.42,
      depthWrite: false,
    });
    this.rainMesh = new THREE.InstancedMesh(rGeo, rMat, rainCount);
    this.rainMesh.frustumCulled = false;
    this.rainDrops = Array.from({ length: rainCount }, () => ({
      x: this.rng.signed() * 47,
      y: this.rng.next() * 34,
      z: this.rng.signed() * 47,
      s: 28 + this.rng.next() * 14,
    }));
    scene.add(this.rainMesh);
  }

  public spawn(
    x: number,
    y: number,
    z: number,
    vx: number,
    vy: number,
    vz: number,
    size: number,
    life: number,
    colorHex: number,
    grow = 1.4,
    gravity = 0,
  ): void {
    const slot = this.particles[this.cursor];
    this.cursor = (this.cursor + 1) % this.particles.length;
    slot.active = true;
    slot.x = x;
    slot.y = y;
    slot.z = z;
    slot.vx = vx;
    slot.vy = vy;
    slot.vz = vz;
    slot.life = life;
    slot.maxLife = life;
    slot.size = size;
    slot.grow = grow;
    slot.gravity = gravity;
    slot.colorHex = colorHex;
  }

  public emitSparks(x: number, y: number, z: number, count = 8, colorHex = 0xfbbf24): void {
    for (let i = 0; i < count; i++) {
      this.spawn(
        x,
        y,
        z,
        this.rng.signed() * 8,
        2.5 + this.rng.next() * 7.5,
        this.rng.signed() * 8,
        0.24,
        0.32 + this.rng.next() * 0.16,
        colorHex,
        0.3,
        -18,
      );
    }
  }

  public emitBackfire(x: number, y: number, z: number, dirX: number, dirZ: number): void {
    for (let i = 0; i < 3; i++) {
      this.spawn(
        x,
        y,
        z,
        dirX * (4 + this.rng.next() * 3) + this.rng.signed() * 0.7,
        0.4 + this.rng.next() * 0.8,
        dirZ * (4 + this.rng.next() * 3) + this.rng.signed() * 0.7,
        0.48 + this.rng.next() * 0.18,
        0.16,
        i === 0 ? 0xfef08a : 0xf97316,
        1.1,
        0,
      );
    }
  }

  public emitDebrisBurst(x: number, y: number, z: number, count = 18, colorHex = 0x94a3b8): void {
    for (let i = 0; i < count; i++) {
      this.spawn(
        x + this.rng.signed() * 2,
        y + this.rng.next() * 3,
        z + this.rng.signed() * 2,
        this.rng.signed() * 10,
        4 + this.rng.next() * 10,
        this.rng.signed() * 10,
        0.9 + this.rng.next() * 0.7,
        0.85 + this.rng.next() * 0.55,
        colorHex,
        0.6,
        -12,
      );
    }
  }

  public update(
    dt: number,
    cameraQuat: THREE.Quaternion,
    focusX: number,
    focusZ: number,
    weather: WeatherMode,
    showRain: boolean,
  ): void {
    for (let i = 0; i < this.particles.length; i++) {
      const p = this.particles[i];
      if (!p.active) {
        _dummy.position.set(0, -999, 0);
        _dummy.scale.set(0.01, 0.01, 0.01);
        _dummy.updateMatrix();
        this.particleMesh.setMatrixAt(i, _dummy.matrix);
        continue;
      }
      p.life -= dt;
      if (p.life <= 0) {
        p.active = false;
        continue;
      }
      p.vy += p.gravity * dt;
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.z += p.vz * dt;
      const t = 1 - p.life / p.maxLife;
      const s = p.size * (1 + t * p.grow);
      _dummy.position.set(p.x, Math.max(0.12, p.y), p.z);
      _dummy.scale.set(s, s, s);
      _dummy.quaternion.copy(cameraQuat);
      _dummy.updateMatrix();
      this.particleMesh.setMatrixAt(i, _dummy.matrix);
      _color.setHex(p.colorHex);
      this.particleMesh.setColorAt(i, _color);
    }
    this.particleMesh.instanceMatrix.needsUpdate = true;
    if (this.particleMesh.instanceColor) this.particleMesh.instanceColor.needsUpdate = true;

    const rainVisible = showRain && (weather === 'light-rain' || weather === 'heavy-rain');
    this.rainMesh.visible = rainVisible;
    if (rainVisible) {
      const isHeavy = weather === 'heavy-rain';
      const activeCount = isHeavy ? this.rainDrops.length : Math.floor(this.rainDrops.length * 0.5);
      for (let i = 0; i < this.rainDrops.length; i++) {
        if (i >= activeCount) {
          _dummy.position.set(0, -999, 0);
          _dummy.scale.set(0.01, 0.01, 0.01);
          _dummy.updateMatrix();
          this.rainMesh.setMatrixAt(i, _dummy.matrix);
          continue;
        }
        const d = this.rainDrops[i];
        d.y -= d.s * dt;
        if (d.y < 0) {
          d.y = 32;
          d.x = this.rng.signed() * 47;
          d.z = this.rng.signed() * 47;
        }
        _dummy.position.set(focusX + d.x, d.y, focusZ + d.z);
        _dummy.scale.set(1, isHeavy ? 1.45 : 1.0, 1);
        _dummy.rotation.set(0, 0, 0.09);
        _dummy.updateMatrix();
        this.rainMesh.setMatrixAt(i, _dummy.matrix);
      }
      this.rainMesh.instanceMatrix.needsUpdate = true;
    }
  }

  public dispose(): void {
    this.smokeTex.dispose();
    this.particleMesh.geometry.dispose();
    (this.particleMesh.material as THREE.Material).dispose();
    this.rainMesh.geometry.dispose();
    (this.rainMesh.material as THREE.Material).dispose();
  }
}
