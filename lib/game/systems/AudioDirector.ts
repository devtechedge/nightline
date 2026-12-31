import { AudioEngine } from '@/lib/game/audio';
import { SeededRng } from '@/lib/game/rng';
import type { ParticleSystem } from '@/lib/game/systems/ParticleSystem';
import type {
  GameSettings,
  PoliceSystemState,
  VehiclePhysicsState,
  VehicleSpec,
  WeatherMode,
} from '@/lib/game/types';

/**
 * Coordinates procedural Web Audio synthesis with game state: engine RPM/load,
 * lift-off exhaust backfires, distant rolling thunder, gear shift pops, and
 * nearest police siren spatialization.
 */
export class AudioDirector {
  public readonly engine = new AudioEngine();
  private lastThrottle = 0;
  private backfireCooldown = 0;
  private thunderTimer = 14;
  private lightningFlash = 0;
  private readonly rng = new SeededRng(0x41b09e2f);

  public getLightningFlash(): number {
    return this.lightningFlash;
  }

  public unlock(): void {
    this.engine.unlock();
  }

  public updateSettings(settings: GameSettings): void {
    this.engine.updateSettings(settings);
  }

  public setRadioEnabled(enabled: boolean): void {
    this.engine.setRadioEnabled(enabled);
  }

  public playCollision(
    intensity: number,
    material: 'metal' | 'concrete' | 'wood' | 'glass' | 'guardrail' = 'metal',
  ): void {
    this.engine.playCollision(intensity, material);
  }

  public playShiftPop(): void {
    this.engine.playShiftPop();
  }

  public playCountdownBeep(isGo = false): void {
    this.engine.playCountdownBeep(isGo);
  }

  public playResultCue(won: boolean): void {
    this.engine.playResultCue(won);
  }

  public updatePaused(spec: VehicleSpec, physics: VehiclePhysicsState, elapsedSec: number): void {
    this.engine.updateFrame({
      spec,
      rpm: physics.rpm,
      turboSpool: 0,
      isDrifting: false,
      driftIntensity: 0,
      nitrousActive: false,
      heatLevel: 0,
      active: false,
      rainIntensity: 0,
      time: elapsedSec,
    });
  }

  public updateDriving(opts: {
    dt: number;
    simDt: number;
    elapsedSec: number;
    throttle: number;
    horn: boolean;
    spec: VehicleSpec;
    physics: VehiclePhysicsState;
    police: PoliceSystemState;
    weather: WeatherMode;
    particles: ParticleSystem;
    turboTier?: number;
    gearboxTier?: number;
    inCover?: boolean;
    inCockpit?: boolean;
  }): void {
    const {
      dt,
      simDt,
      elapsedSec,
      throttle,
      horn,
      spec,
      physics,
      police,
      weather,
      particles,
      turboTier,
      gearboxTier,
      inCover,
      inCockpit,
    } = opts;
    if (this.backfireCooldown > 0) this.backfireCooldown -= dt;

    // Sharp throttle lift-off at high RPM triggers exhaust crackle + flame burst
    if (
      this.lastThrottle > 0.7 &&
      throttle < 0.15 &&
      physics.rpm > spec.handling.redlineRpm * 0.68 &&
      this.backfireCooldown <= 0
    ) {
      this.engine.playBackfire();
      const bx = Math.sin(physics.heading) * 2.15;
      const bz = Math.cos(physics.heading) * 2.15;
      particles.emitBackfire(physics.x + bx, 0.44, physics.z + bz, bx * 0.4, bz * 0.4);
      this.backfireCooldown = 0.42;
    }
    this.lastThrottle = throttle;

    // Distant rolling thunder + synced sky lightning flash in heavy rain
    if (this.lightningFlash > 0) {
      this.lightningFlash = Math.max(0, this.lightningFlash - dt * 2.8);
    }
    if (weather === 'heavy-rain') {
      this.thunderTimer -= simDt;
      if (this.thunderTimer <= 0) {
        this.engine.playThunder();
        this.lightningFlash = 1.0;
        this.thunderTimer = this.rng.range(14, 26);
      }
    } else {
      this.thunderTimer = 14;
    }

    // Spatialized up-to-3 nearest police cruisers for multi-unit Doppler sirens
    const policeOffsets = police.units
      .map((u) => ({
        dx: u.x - physics.x,
        dz: u.z - physics.z,
        d: Math.hypot(u.x - physics.x, u.z - physics.z),
        archetype: u.archetype,
      }))
      .sort((a, b) => a.d - b.d)
      .slice(0, 3)
      .map(({ dx, dz, archetype }) => ({ dx, dz, archetype }));
    const nearestPolOffset = policeOffsets[0] ? { dx: policeOffsets[0].dx, dz: policeOffsets[0].dz } : null;

    const rainIntensity = weather === 'heavy-rain' ? 1 : weather === 'light-rain' ? 0.5 : 0;
    this.engine.updateFrame({
      spec,
      rpm: physics.rpm,
      turboSpool: physics.turboSpool,
      isDrifting: physics.isDrifting,
      driftIntensity: Math.min(1, physics.driftAngleDeg / 45),
      nitrousActive: physics.nitrousActive,
      heatLevel: police.heatLevel,
      active: true,
      rainIntensity,
      time: elapsedSec,
      speedKmh: physics.speedKmh,
      surface: physics.surface,
      nearestPoliceOffset: nearestPolOffset,
      policeOffsets,
      chopperActive: police.chopperActive,
      hornActive: horn,
      turboTier,
      gearboxTier,
      inCover,
      inCockpit,
    });
  }

  public dispose(): void {
    this.engine.dispose();
  }
}
