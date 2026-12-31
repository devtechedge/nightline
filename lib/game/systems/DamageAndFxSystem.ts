import { SeededRng } from '@/lib/game/rng';
import type { VehicleRig } from '@/lib/game/vehicleMesh';
import type { ParticleSystem } from '@/lib/game/systems/ParticleSystem';
import type { DecalSystem } from '@/lib/game/systems/DecalSystem';
import type { VehiclePhysicsState, VehicleSpec, WeatherMode } from '@/lib/game/types';

/**
 * Synchronizes player vehicle transform, suspension pitch/roll, motorcycle lean/wheelie,
 * damage paint wear, lights, exhaust flames, tire smoke tinted by tire temperature,
 * wet rooster-tail spray, gravel dust, puncture sparks, skidmarks, and NOS plumes.
 */
export class DamageAndFxSystem {
  private readonly rng = new SeededRng(0x2a8f31c7);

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
    elapsedSec?: number;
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
      elapsedSec = 0,
    } = opts;

    rig.root.position.set(renderX, renderY, renderZ);
    rig.root.rotation.y = renderHeading;

    if (rig.isBike) {
      rig.bodyGroup.rotation.z = (physics.bikeLean ?? 0) + (physics.terrainRoll ?? 0) * 0.55;
      rig.bodyGroup.rotation.x = -(physics.wheelieAngle ?? 0) + (physics.terrainPitch ?? 0) * 0.75;
    } else {
      rig.bodyGroup.rotation.z = physics.suspensionRoll + (physics.terrainRoll ?? 0);
      rig.bodyGroup.rotation.x = physics.suspensionPitch + (physics.terrainPitch ?? 0);
    }

    for (const w of rig.wheels) w.rotation.x = -physics.wheelSpin;
    for (const fp of rig.frontWheelPivots) fp.rotation.y = physics.steerAngle;
    for (const mat of rig.brakeLightMats) mat.emissiveIntensity = physics.braking ? 5.6 : 1.8;
    const heat = Math.max(0, Math.min(1, physics.brakeHeat ?? 0));
    if (rig.setBrakeHeat) {
      rig.setBrakeHeat(heat);
    } else if (rig.brakeRotorMats) {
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
      if (fl.visible) fl.scale.set(1, 0.85 + this.rng.next() * 0.6, 1);
    }

    rig.setDamageLevel?.(physics.damage, elapsedSec);

    // Update live cockpit dashboard if mounted
    rig.cockpit?.update(physics, spec.handling.redlineRpm);

    // Tire smoke (tinted by tireTemp) / wet rooster-tail spray / gravel dust / sparks + skidmarks
    const surf = physics.surface;
    const isPuddle = surf === 'puddle';
    const isWet = surf === 'wet-tarmac' || isPuddle;
    const isGravel = surf === 'gravel';
    const bx = Math.sin(renderHeading) * 1.45;
    const bz = Math.cos(renderHeading) * 1.45;

    if (physics.isDrifting || physics.burnout) {
      const side = this.rng.next() > 0.5 ? 0.82 : -0.82;
      const sx = Math.cos(renderHeading) * side;
      const sz = -Math.sin(renderHeading) * side;
      const temp = Math.max(0, Math.min(1, physics.tireTemp));
      // Cool tires = light pale vapor, hot tires = dense warm-gray/amber-tinted smoke
      const col = isWet
        ? 0xbae6fd
        : isGravel
          ? 0xd6bfa2
          : temp > 0.78
            ? 0xe2d4c2
            : temp > 0.52
              ? 0xdbe2ea
              : 0xcbd5e1;
      particles.spawn(
        renderX + sx + bx,
        renderY + 0.28,
        renderZ + sz + bz,
        this.rng.signed() * 1.0,
        1.15 + this.rng.next() * 1.45 + temp * 0.4,
        this.rng.signed() * 1.0,
        0.64 + temp * 0.26,
        0.62 + temp * 0.22,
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
        {
          surface: surf,
          tireTemp: temp,
          punctured: (physics.tirePunctureTimer ?? 0) > 0,
          slipRatioScale: 0.9 + Math.min(0.65, physics.driftAngleDeg / 65),
        },
      );
    } else if ((isWet || isGravel) && physics.speedKmh > 55) {
      const chance = isPuddle ? 0.82 : isGravel ? 0.58 : 0.4;
      if (this.rng.next() < chance) {
        const side = this.rng.next() > 0.5 ? 0.85 : -0.85;
        const sx = Math.cos(renderHeading) * side;
        const sz = -Math.sin(renderHeading) * side;
        const backX = Math.sin(renderHeading) * 2.1;
        const backZ = Math.cos(renderHeading) * 2.1;
        const sprayLift = isPuddle ? 2.2 : isGravel ? 1.1 : 1.35;
        particles.spawn(
          renderX + backX + sx,
          renderY + 0.22,
          renderZ + backZ + sz,
          this.rng.signed() * 0.9,
          0.7 + this.rng.next() * sprayLift,
          this.rng.signed() * 0.9,
          isPuddle ? 0.72 : 0.52,
          isPuddle ? 0.48 : 0.36,
          isWet ? 0xe0f2fe : 0xc8b292,
        );
      }
    }

    // Progressive hood steam / engine smoke when heavily damaged (>35%)
    if (physics.damage > 0.35 && this.rng.next() < (physics.damage > 0.68 ? 0.52 : 0.24)) {
      const fx = -Math.sin(renderHeading) * 1.45;
      const fz = -Math.cos(renderHeading) * 1.45;
      const darkSmoke = physics.damage > 0.68;
      particles.spawn(
        renderX + fx + this.rng.signed() * 0.35,
        renderY + 0.88,
        renderZ + fz + this.rng.signed() * 0.35,
        this.rng.signed() * 0.6,
        1.6 + this.rng.next() * 1.4,
        this.rng.signed() * 0.6,
        darkSmoke ? 0.62 : 0.44,
        0.75 + this.rng.next() * 0.35,
        darkSmoke ? 0x334155 : 0xe2e8f0,
      );
    }

    // Exhaust backfire pops during aggressive high-RPM shifts or lift-off overrun
    if (
      (physics.backfirePop || (physics.shiftCooldown > 0.11 && physics.speedKmh > 65)) &&
      this.rng.next() < (physics.backfirePop ? 0.65 : 0.45)
    ) {
      particles.emitBackfire(
        renderX + bx,
        renderY + 0.38,
        renderZ + bz,
        Math.sin(renderHeading),
        Math.cos(renderHeading),
      );
    }

    // Extra white steam jet if radiator is leaking from heavy front damage
    if ((physics.radiatorLeak ?? 0) > 0.2 && this.rng.next() < 0.35) {
      const fx = -Math.sin(renderHeading) * 1.55;
      const fz = -Math.cos(renderHeading) * 1.55;
      particles.spawn(
        renderX + fx,
        renderY + 0.92,
        renderZ + fz,
        this.rng.signed() * 0.45,
        2.1 + this.rng.next() * 1.2,
        this.rng.signed() * 0.45,
        0.52,
        0.68,
        0xf1f5f9,
      );
    }

    // Punctured tire rim sparks + heavy landing bottom-out sparks
    if ((physics.tirePunctureTimer ?? 0) > 0 && physics.speedKmh > 30 && this.rng.next() < 0.72) {
      const side = (physics.puncturedSide ?? 1) * 0.82;
      const sx = Math.cos(renderHeading) * side;
      const sz = -Math.sin(renderHeading) * side;
      particles.emitSparks(renderX + sx + bx, renderY + 0.16, renderZ + sz + bz, 2, 0xfbbf24);
    }
    if (physics.lastLandingImpact > 0.38) {
      particles.emitSparks(renderX, renderY + 0.15, renderZ, Math.min(10, Math.round(physics.lastLandingImpact * 9)), 0xf59e0b);
    }

    if (physics.nitrousActive) {
      const backX = Math.sin(renderHeading) * 2.3;
      const backZ = Math.cos(renderHeading) * 2.3;
      particles.spawn(
        renderX + backX,
        renderY + 0.48,
        renderZ + backZ,
        this.rng.signed() * 0.65,
        0.4,
        this.rng.signed() * 0.65,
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
