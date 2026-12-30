import type { VehicleRig } from '@/lib/game/vehicleMesh';
import type { ParticleSystem } from '@/lib/game/systems/ParticleSystem';
import type { DecalSystem } from '@/lib/game/systems/DecalSystem';
import type { VehiclePhysicsState, VehicleSpec, WeatherMode } from '@/lib/game/types';

/**
 * Synchronizes player vehicle transform, suspension pitch/roll, motorcycle lean/wheelie,
 * damage paint wear, lights, exhaust flames, tire smoke, wet spray, skidmarks, and NOS plumes.
 */
export class DamageAndFxSystem {
  public applyRigLighting(rig: VehicleRig, weather: WeatherMode): void {
    const isDay = weather === 'day';
    const isSunset = weather === 'sunset';
    const showNightGlow = !isDay;
    if (rig.headlightPool) rig.headlightPool.visible = showNightGlow;
    if (rig.underglowLight) rig.underglowLight.visible = showNightGlow;
    const headIntensity = isDay ? 0.38 : isSunset ? 1.35 : 3.6;
    for (const hm of rig.headlightMats) {
      hm.emissiveIntensity = headIntensity;
    }
  }

  public syncPlayerRig(opts: {
    rig: VehicleRig;
    spec: VehicleSpec;
    physics: VehiclePhysicsState;
    renderX: number;
    renderY: number;
    renderZ: number;
    renderHeading: number;
    weather: WeatherMode;
    headlightFlashActive: boolean;
    particles: ParticleSystem;
    decals: DecalSystem;
  }): void {
    const {
      rig,
      spec,
      physics,
      renderX,
      renderY,
      renderZ,
      renderHeading,
      weather,
      headlightFlashActive,
      particles,
      decals,
    } = opts;

    rig.root.position.set(renderX, renderY, renderZ);
    rig.root.rotation.y = renderHeading;

    if (rig.isBike) {
      rig.bodyGroup.rotation.z = physics.bikeLean ?? 0;
      rig.bodyGroup.rotation.x = -(physics.wheelieAngle ?? 0);
    } else {
      rig.bodyGroup.rotation.z = physics.suspensionRoll;
      rig.bodyGroup.rotation.x = physics.suspensionPitch;
    }

    for (const w of rig.wheels) w.rotation.x = -physics.wheelSpin;
    for (const fp of rig.frontWheelPivots) fp.rotation.y = physics.steerAngle;
    for (const mat of rig.brakeLightMats) mat.emissiveIntensity = physics.braking ? 5.6 : 1.8;
    if (rig.brakeRotorMats) {
      const heat = Math.max(0, Math.min(1, physics.brakeHeat ?? 0));
      for (const rm of rig.brakeRotorMats) {
        rm.emissiveIntensity = heat > 0.18 ? (heat - 0.18) * 3.8 : 0;
      }
    }

    if (headlightFlashActive) {
      for (const hm of rig.headlightMats) hm.emissiveIntensity = 5.5;
    } else if (weather === 'day') {
      for (const hm of rig.headlightMats) hm.emissiveIntensity = 0.38;
    }

    for (const fl of rig.flameMeshes) {
      fl.visible = physics.nitrousActive || physics.shiftCooldown > 0.08;
      if (fl.visible) fl.scale.set(1, 0.85 + Math.random() * 0.6, 1);
    }

    rig.setDamageLevel?.(physics.damage);

    // Tire smoke / wet spray / gravel dust + persistent skidmarks
    const surf = physics.surface;
    const isWet = surf === 'wet-tarmac' || surf === 'puddle';
    if (physics.isDrifting || physics.burnout) {
      const side = Math.random() > 0.5 ? 0.8 : -0.8;
      const sx = Math.cos(renderHeading) * side;
      const sz = -Math.sin(renderHeading) * side;
      const bx = Math.sin(renderHeading) * 1.4;
      const bz = Math.cos(renderHeading) * 1.4;
      const col = isWet ? 0xbae6fd : surf === 'gravel' ? 0xd6bfa2 : 0xcbd5e1;
      particles.spawn(
        renderX + sx + bx,
        0.28,
        renderZ + sz + bz,
        (Math.random() - 0.5) * 1.9,
        1.2 + Math.random() * 1.4,
        (Math.random() - 0.5) * 1.9,
        0.68,
        0.65,
        col,
      );
      decals.emitPair(
        renderX,
        renderZ,
        renderHeading,
        spec.geometry.trackWidth * 0.45,
        spec.geometry.wheelbase * 0.42,
        isWet,
        rig.isBike,
      );
    } else if ((isWet || surf === 'gravel') && physics.speedKmh > 65 && Math.random() < 0.45) {
      const bx = Math.sin(renderHeading) * 2.0;
      const bz = Math.cos(renderHeading) * 2.0;
      particles.spawn(
        renderX + bx + (Math.random() - 0.5) * 1.2,
        0.22,
        renderZ + bz + (Math.random() - 0.5) * 1.2,
        (Math.random() - 0.5) * 1.5,
        0.8 + Math.random() * 1.0,
        (Math.random() - 0.5) * 1.5,
        0.55,
        0.38,
        isWet ? 0xe0f2fe : 0xc8b292,
      );
    }
    if (physics.nitrousActive) {
      const bx = Math.sin(renderHeading) * 2.3;
      const bz = Math.cos(renderHeading) * 2.3;
      particles.spawn(
        renderX + bx,
        0.48,
        renderZ + bz,
        (Math.random() - 0.5) * 1.2,
        0.4,
        (Math.random() - 0.5) * 1.2,
        0.44,
        0.25,
        0x22d3ee,
      );
    }
  }

  public emitCollisionFx(particles: ParticleSystem, x: number, z: number, impactSpeed: number): void {
    const count = Math.min(18, Math.max(5, Math.round(impactSpeed * 0.45)));
    particles.emitSparks(x, 0.7, z, count, 0xfbbf24);
    if (impactSpeed > 18) {
      particles.emitDebrisBurst(x, 0.85, z, 8, 0xcbd5e1);
    }
  }
}
