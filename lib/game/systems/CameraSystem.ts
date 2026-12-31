import * as THREE from 'three';
import { valueNoise1D } from '@/lib/game/rng';
import { segmentIntersectsAABB } from '@/lib/game/police';
import type { ColliderAABB } from '@/lib/game/physics';
import type { CameraMode, ReplayCameraPreset, VehiclePhysicsState } from '@/lib/game/types';

const _targetPos = new THREE.Vector3();
const _targetLook = new THREE.Vector3();

/**
 * Manages spring-damper rigs across all 6 camera modes with dynamic velocity /
 * steering look-ahead, speed-sensitive lateral drift lag, AABB occlusion pull-in,
 * rear-view look-back, speed-reactive FOV, deterministic value-noise shake,
 * plus Photo Mode free-cam orbit/pan/zoom.
 */
export class CameraSystem {
  public readonly camera: THREE.PerspectiveCamera;
  public mode: CameraMode = 'chase';
  public camPos = new THREE.Vector3(0, 6, 12);
  public camLook = new THREE.Vector3(0, 1.5, -10);
  public trauma = 0;

  // Garage orbit
  public garageYaw = 2.45;
  public garagePitch = 0.24;
  public garageDist = 8.4;

  // Photo mode free-cam orbit
  public photoActive = false;
  public photoYaw = 0.65;
  public photoPitch = 0.2;
  public photoDist = 7.2;
  public photoFov = 48;
  public photoHeightOffset = 0.9;

  constructor(camera: THREE.PerspectiveCamera) {
    this.camera = camera;
  }

  public addTrauma(amount: number): void {
    this.trauma = Math.min(1, this.trauma + amount);
  }

  public snapBehind(x: number, y: number, z: number, heading: number): void {
    const fwdX = -Math.sin(heading);
    const fwdZ = -Math.cos(heading);
    this.camPos.set(x - fwdX * 9.5, y + 4.2, z - fwdZ * 9.5);
    this.camLook.set(x + fwdX * 10, y + 1.4, z + fwdZ * 10);
  }

  public updateTitleShowcase(dt: number, elapsedSec: number, carX: number, carZ: number, heading: number): void {
    const fwdX = -Math.sin(heading);
    const fwdZ = -Math.cos(heading);
    const rightX = Math.cos(heading);
    const rightZ = -Math.sin(heading);

    const sway = Math.sin(elapsedSec * 0.22) * 1.35;
    const cx = carX + fwdX * 6.9 + rightX * (4.4 + sway);
    const cz = carZ + fwdZ * 6.9 + rightZ * (4.4 + sway);
    const cy = 2.05 + Math.sin(elapsedSec * 0.35) * 0.18;
    this.camera.position.set(cx, cy, cz);
    this.camera.lookAt(carX - rightX * 0.4, 1.05, carZ - rightZ * 0.4);
    this.camera.fov = THREE.MathUtils.damp(this.camera.fov, 50, 4, dt);
    this.camera.updateProjectionMatrix();
  }

  public setGarageCameraPreset(preset: 'standard' | 'low' | 'detail'): void {
    if (preset === 'low') {
      this.garageYaw = 2.25;
      this.garagePitch = 0.09;
      this.garageDist = 6.9;
    } else if (preset === 'detail') {
      this.garageYaw = 1.65;
      this.garagePitch = 0.16;
      this.garageDist = 4.9;
    } else {
      this.garageYaw = 2.45;
      this.garagePitch = 0.24;
      this.garageDist = 8.4;
    }
  }

  public updateGarage(dt: number, isDragging: boolean): void {
    if (!isDragging) {
      this.garageYaw += dt * 0.2;
    }
    const y = 260 + 0.65 + Math.sin(this.garagePitch) * this.garageDist;
    const horiz = Math.cos(this.garagePitch) * this.garageDist;
    this.camera.position.set(Math.sin(this.garageYaw) * horiz, y, Math.cos(this.garageYaw) * horiz);
    this.camera.lookAt(0, 260.25, 0);
    this.camera.fov = THREE.MathUtils.damp(this.camera.fov, 44, 5, dt);
    this.camera.updateProjectionMatrix();
  }

  public updatePhotoMode(targetX: number, targetY: number, targetZ: number): void {
    const horiz = Math.cos(this.photoPitch) * this.photoDist;
    this.camera.position.set(
      targetX + Math.sin(this.photoYaw) * horiz,
      targetY + this.photoHeightOffset + Math.sin(this.photoPitch) * this.photoDist,
      targetZ + Math.cos(this.photoYaw) * horiz,
    );
    this.camera.lookAt(targetX, targetY + 0.95, targetZ);
    if (Math.abs(this.camera.fov - this.photoFov) > 0.05) {
      this.camera.fov = this.photoFov;
      this.camera.updateProjectionMatrix();
    }
  }

  /**
   * Pulls chase camera toward the vehicle if a solid building/wall collider
   * intersects the line of sight between player and desired camera position.
   */
  private resolveOcclusion(
    px: number,
    pz: number,
    desiredX: number,
    desiredZ: number,
    colliders?: readonly ColliderAABB[],
  ): { x: number; z: number } {
    if (!colliders || colliders.length === 0) return { x: desiredX, z: desiredZ };
    const dx = desiredX - px;
    const dz = desiredZ - pz;
    const fullDist = Math.hypot(dx, dz);
    if (fullDist < 2.2) return { x: desiredX, z: desiredZ };

    let blocked = false;
    for (const c of colliders) {
      if (c.height !== undefined && c.height < 2.4) continue;
      if (segmentIntersectsAABB(px, pz, desiredX, desiredZ, c)) {
        blocked = true;
        break;
      }
    }
    if (!blocked) return { x: desiredX, z: desiredZ };

    // Binary search closest unobstructed fraction along the boom arm
    let lo = 0.28;
    let hi = 1.0;
    for (let i = 0; i < 6; i++) {
      const mid = (lo + hi) * 0.5;
      const mx = px + dx * mid;
      const mz = pz + dz * mid;
      let hit = false;
      for (const c of colliders) {
        if (c.height !== undefined && c.height < 2.4) continue;
        if (segmentIntersectsAABB(px, pz, mx, mz, c)) {
          hit = true;
          break;
        }
      }
      if (hit) hi = mid;
      else lo = mid;
    }
    const safeT = Math.max(0.28, lo - 0.04);
    return { x: px + dx * safeT, z: pz + dz * safeT };
  }

  public updateDriving(
    dt: number,
    elapsedSec: number,
    p: VehiclePhysicsState,
    shakeScale: number,
    overrideMode?: ReplayCameraPreset,
    colliders?: readonly ColliderAABB[],
    lookBack = false,
  ): void {
    const mode = overrideMode ?? this.mode;
    const fwdX = -Math.sin(p.heading);
    const fwdZ = -Math.cos(p.heading);
    const rightX = Math.cos(p.heading);
    const rightZ = -Math.sin(p.heading);

    this.trauma = Math.max(0, this.trauma - dt * 1.95);
    const rumbleBoost =
      p.surface === 'rumble-strip' || p.surface === 'gravel' ? Math.min(0.12, p.speedKmh * 0.0005) : 0;
    const shake = (this.trauma * this.trauma * 0.36 + rumbleBoost) * shakeScale;

    // Velocity & steering corner look-ahead + speed-sensitive lateral drift lag
    const lookAheadSide = THREE.MathUtils.clamp(p.steerAngle * 3.8 + p.driftAngleDeg * 0.045, -3.2, 3.2);
    const velMag = Math.max(1, Math.hypot(p.vx, p.vz));
    const speedFactor = Math.min(1, p.speedKmh / 180);
    const driftBlend = Math.min(0.38, (Math.abs(p.driftAngleDeg) / 85) * (0.65 + speedFactor * 0.35));
    const aimX = THREE.MathUtils.lerp(fwdX, p.vx / velMag, driftBlend);
    const aimZ = THREE.MathUtils.lerp(fwdZ, p.vz / velMag, driftBlend);
    const driftLag = THREE.MathUtils.clamp((p.latG ?? 0) * -0.45 * speedFactor, -1.65, 1.65);

    if (lookBack && mode !== 'replay') {
      const dist = mode === 'cockpit' || mode === 'hood' || mode === 'bumper' ? 0.6 : 7.6;
      const height = mode === 'cockpit' || mode === 'hood' ? 1.4 : 2.95;
      const desiredX = p.x + fwdX * dist;
      const desiredZ = p.z + fwdZ * dist;
      const occ = mode === 'chase' || mode === 'close-chase'
        ? this.resolveOcclusion(p.x, p.z, desiredX, desiredZ, colliders)
        : { x: desiredX, z: desiredZ };
      this.camera.position.set(occ.x, p.y + height, occ.z);
      this.camera.lookAt(p.x - fwdX * 26, p.y + 1.15, p.z - fwdZ * 26);
    } else if (mode === 'chase' || mode === 'close-chase') {
      const dist = mode === 'chase' ? 8.1 + (p.speedKmh / 350) * 1.9 : 5.95 + (p.speedKmh / 360) * 0.85;
      const height = mode === 'chase' ? 3.2 : 2.28;
      const rawX = p.x - aimX * dist + rightX * (p.steerAngle * -1.45 + driftLag);
      const rawZ = p.z - aimZ * dist + rightZ * (p.steerAngle * -1.45 + driftLag);
      const occ = this.resolveOcclusion(p.x, p.z, rawX, rawZ, colliders);
      const pullRatio = Math.hypot(occ.x - p.x, occ.z - p.z) / Math.max(0.1, Math.hypot(rawX - p.x, rawZ - p.z));
      _targetPos.set(
        occ.x,
        p.y + height + (1 - pullRatio) * 1.4 + p.suspensionPitch * -0.45,
        occ.z,
      );
      _targetLook.set(
        p.x + aimX * 14.5 + rightX * lookAheadSide,
        p.y + 1.28,
        p.z + aimZ * 14.5 + rightZ * lookAheadSide,
      );
      const damp = 1 - Math.exp(-(pullRatio < 0.92 ? 18 : 9.8) * dt);
      this.camPos.lerp(_targetPos, damp);
      this.camLook.lerp(_targetLook, damp);
      this.camera.position.copy(this.camPos);
      this.camera.lookAt(this.camLook);
    } else if (mode === 'hood') {
      this.camera.position.set(p.x + fwdX * 0.85, p.y + 1.28, p.z + fwdZ * 0.85);
      this.camera.lookAt(
        p.x + fwdX * 30 + rightX * lookAheadSide,
        p.y + 1.0,
        p.z + fwdZ * 30 + rightZ * lookAheadSide,
      );
    } else if (mode === 'cockpit') {
      this.camera.position.set(
        p.x - fwdX * 0.08 + rightX * -0.28,
        p.y + 1.24 + p.suspensionPitch * -0.06,
        p.z - fwdZ * 0.08 + rightZ * -0.28,
      );
      this.camera.lookAt(
        p.x + fwdX * 26 + rightX * (lookAheadSide * 0.85),
        p.y + 0.85,
        p.z + fwdZ * 26 + rightZ * (lookAheadSide * 0.85),
      );
    } else if (mode === 'bumper') {
      this.camera.position.set(p.x + fwdX * 2.1, p.y + 0.62, p.z + fwdZ * 2.1);
      this.camera.lookAt(p.x + fwdX * 32, p.y + 0.55, p.z + fwdZ * 32);
    } else if (mode === 'trackside') {
      // Sweeping low-angle broadcast TV camera anchored along the car's forward corridor
      const anchorX = Math.round(p.x / 52) * 52 + 16;
      const anchorZ = Math.round(p.z / 52) * 52 - 14;
      _targetPos.set(anchorX, p.y + 2.1, anchorZ);
      this.camPos.lerp(_targetPos, 1 - Math.exp(-3.2 * dt));
      this.camera.position.copy(this.camPos);
      this.camera.lookAt(p.x, p.y + 0.9, p.z);
    } else if (mode === 'helicopter') {
      // High-altitude news chopper tracking shot with gentle circular drift
      const drift = elapsedSec * 0.28;
      _targetPos.set(
        p.x + Math.sin(drift) * 20,
        p.y + 18 + Math.sin(elapsedSec * 0.7) * 1.6,
        p.z + Math.cos(drift) * 20,
      );
      this.camPos.lerp(_targetPos, 1 - Math.exp(-2.8 * dt));
      this.camera.position.copy(this.camPos);
      this.camera.lookAt(p.x + fwdX * 4, p.y + 0.8, p.z + fwdZ * 4);
    } else {
      // Dynamic cinematic replay / orbit showcase
      const a = elapsedSec * 0.55;
      const dist = mode === 'orbit' ? 7.8 : 9.5 + Math.sin(elapsedSec * 0.35) * 2.2;
      this.camera.position.set(
        p.x + Math.sin(a) * dist,
        p.y + (mode === 'orbit' ? 2.6 : 3.6) + Math.cos(elapsedSec * 0.4) * (mode === 'orbit' ? 0.5 : 1.1),
        p.z + Math.cos(a) * dist,
      );
      this.camera.lookAt(p.x, p.y + 1.05, p.z);
    }

    if (shake > 0.001) {
      const freq = 28;
      this.camera.position.x += valueNoise1D(elapsedSec * freq + 3.1) * shake * 0.65;
      this.camera.position.y += valueNoise1D(elapsedSec * freq + 17.7) * shake * 0.5;
      this.camera.rotation.z += valueNoise1D(elapsedSec * freq * 0.7 + 41.3) * shake * 0.04;
    }

    const boostFov = (p.drafting ?? 0) * 3.5 + (p.nitrousActive ? 8.5 : 0);
    const targetFov = 58 + Math.min(24, (p.speedKmh / 330) * 19) + boostFov;
    this.camera.fov = THREE.MathUtils.damp(this.camera.fov, targetFov, 6.2, dt);
    this.camera.updateProjectionMatrix();
  }
}
