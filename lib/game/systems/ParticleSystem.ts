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

interface DebrisSlot {
  active: boolean;
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  vz: number;
  rx: number;
  ry: number;
  vrx: number;
  vry: number;
  scale: number;
  life: number;
  colorHex: number;
}

const _dummy = new THREE.Object3D();
const _color = new THREE.Color();

/**
 * Pooled InstancedMesh particle system for tire smoke, wet road spray, gravel
 * dust, collision sparks, exhaust backfires, nitrous plumes, tumbling 3D debris, and rain.
 */
export class ParticleSystem {
  public readonly particleMesh: THREE.InstancedMesh;
  public readonly debrisMesh: THREE.InstancedMesh;
  public readonly rainMesh: THREE.InstancedMesh;
  private readonly smokeTex: THREE.CanvasTexture;
  private readonly particles: ParticleSlot[];
  private readonly debris: DebrisSlot[];
  private readonly rainDrops: { x: number; y: number; z: number; s: number }[];
  private readonly rng = new SeededRng(0x6c42b9d1);
  private cursor = 0;
  private debrisCursor = 0;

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

    // Pooled tumbling 3D debris chunks (breakers, roadblocks, billboards, traffic impacts)
    const dGeo = new THREE.BoxGeometry(0.42, 0.24, 0.56);
    const dMat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.65, metalness: 0.35 });
    const debrisCount = 96;
    this.debrisMesh = new THREE.InstancedMesh(dGeo, dMat, debrisCount);
    this.debrisMesh.frustumCulled = false;
    this.debris = Array.from({ length: debrisCount }, () => ({
      active: false,
      x: 0,
      y: -999,
      z: 0,
      vx: 0,
      vy: 0,
      vz: 0,
      rx: 0,
      ry: 0,
      vrx: 0,
      vry: 0,
      scale: 0.5,
      life: 0,
      colorHex: 0x94a3b8,
    }));
    scene.add(this.debrisMesh);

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
    const puffCount = Math.max(4, Math.floor(count * 0.45));
    for (let i = 0; i < puffCount; i++) {
      this.spawn(
        x + this.rng.signed() * 2,
        y + this.rng.next() * 2.5,
        z + this.rng.signed() * 2,
        this.rng.signed() * 9,
        3.5 + this.rng.next() * 8,
        this.rng.signed() * 9,
        0.95 + this.rng.next() * 0.7,
        0.75 + this.rng.next() * 0.45,
        colorHex,
        0.9,
        -8,
      );
    }
    for (let i = 0; i < count; i++) {
      const slot = this.debris[this.debrisCursor];
      this.debrisCursor = (this.debrisCursor + 1) % this.debris.length;
      slot.active = true;
      slot.x = x + this.rng.signed() * 1.4;
      slot.y = y + 0.35 + this.rng.next() * 1.2;
      slot.z = z + this.rng.signed() * 1.4;
      slot.vx = this.rng.signed() * 14;
      slot.vy = 4.5 + this.rng.next() * 9.5;
      slot.vz = this.rng.signed() * 14;
      slot.rx = this.rng.next() * Math.PI * 2;
      slot.ry = this.rng.next() * Math.PI * 2;
      slot.vrx = this.rng.signed() * 12;
      slot.vry = this.rng.signed() * 12;
      slot.scale = 0.55 + this.rng.next() * 0.95;
      slot.life = 1.6 + this.rng.next() * 1.1;
      slot.colorHex = colorHex;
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

    // Update tumbling 3D debris chunks with gravity and ground bounce
    for (let i = 0; i < this.debris.length; i++) {
      const d = this.debris[i];
      if (!d.active) {
        _dummy.position.set(0, -999, 0);
        _dummy.scale.set(0.01, 0.01, 0.01);
        _dummy.updateMatrix();
        this.debrisMesh.setMatrixAt(i, _dummy.matrix);
        continue;
      }
      d.life -= dt;
      if (d.life <= 0) {
        d.active = false;
        continue;
      }
      d.vy -= 21 * dt;
      d.x += d.vx * dt;
      d.y += d.vy * dt;
      d.z += d.vz * dt;
      if (d.y < 0.14) {
        d.y = 0.14;
        d.vy = Math.abs(d.vy) * 0.42;
        d.vx *= 0.78;
        d.vz *= 0.78;
        d.vrx *= 0.72;
        d.vry *= 0.72;
      }
      d.rx += d.vrx * dt;
      d.ry += d.vry * dt;
      const fadeScale = d.life < 0.4 ? d.scale * (d.life / 0.4) : d.scale;
      _dummy.position.set(d.x, d.y, d.z);
      _dummy.rotation.set(d.rx, d.ry, 0);
      _dummy.scale.set(fadeScale, fadeScale, fadeScale);
      _dummy.updateMatrix();
      this.debrisMesh.setMatrixAt(i, _dummy.matrix);
      _color.setHex(d.colorHex);
      this.debrisMesh.setColorAt(i, _color);
    }
    this.debrisMesh.instanceMatrix.needsUpdate = true;
    if (this.debrisMesh.instanceColor) this.debrisMesh.instanceColor.needsUpdate = true;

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
    this.debrisMesh.geometry.dispose();
    (this.debrisMesh.material as THREE.Material).dispose();
    this.rainMesh.geometry.dispose();
    (this.rainMesh.material as THREE.Material).dispose();
  }
}
