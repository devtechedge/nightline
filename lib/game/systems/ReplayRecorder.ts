import type { ReplayCameraPreset, ReplayFrame, ReplayHudState, ReplayTimelineMarker } from '@/lib/game/types';

function lerpAngle(a: number, b: number, t: number): number {
  let diff = b - a;
  while (diff > Math.PI) diff -= Math.PI * 2;
  while (diff < -Math.PI) diff += Math.PI * 2;
  return a + diff * t;
}

/**
 * Pure linear + angular interpolation between two ReplayFrames.
 * Used by both Replay Theater playback and unit tests.
 */
export function interpolateReplayFrame(a: ReplayFrame, b: ReplayFrame, alpha: number): ReplayFrame {
  const t = Math.max(0, Math.min(1, alpha));
  return {
    t: a.t + (b.t - a.t) * t,
    x: a.x + (b.x - a.x) * t,
    y: a.y + (b.y - a.y) * t,
    z: a.z + (b.z - a.z) * t,
    heading: lerpAngle(a.heading, b.heading, t),
    pitch: a.pitch + (b.pitch - a.pitch) * t,
    roll: a.roll + (b.roll - a.roll) * t,
    steer: a.steer + (b.steer - a.steer) * t,
    speedKmh: a.speedKmh + (b.speedKmh - a.speedKmh) * t,
    nitrousActive: t < 0.5 ? a.nitrousActive : b.nitrousActive,
    braking: t < 0.5 ? a.braking : b.braking,
    wheelSpin: a.wheelSpin + (b.wheelSpin - a.wheelSpin) * t,
    bikeLean: a.bikeLean + (b.bikeLean - a.bikeLean) * t,
    wheelieAngle: a.wheelieAngle + (b.wheelieAngle - a.wheelieAngle) * t,
  };
}

/**
 * Fixed-capacity ring-buffered replay recorder & playback controller (~30s at 60Hz).
 */
export class ReplayRecorder {
  public frames: ReplayFrame[] = [];
  public active = false;
  public playing = false;
  public speed: 0.25 | 0.5 | 1 | 2 = 1;
  public cursor = 0;
  public cameraPreset: ReplayCameraPreset = 'replay';

  private sampleAccum = 0;
  private readonly maxFrames: number;
  private readonly sampleIntervalSec: number;

  constructor(maxFrames = 1800, sampleHz = 60) {
    this.maxFrames = maxFrames;
    this.sampleIntervalSec = 1 / Math.max(10, sampleHz);
  }

  public clear(): void {
    this.frames = [];
    this.sampleAccum = 0;
    this.active = false;
    this.playing = false;
    this.cursor = 0;
  }

  public record(dt: number, frame: ReplayFrame): void {
    this.sampleAccum += dt;
    if (this.sampleAccum < this.sampleIntervalSec) return;
    this.sampleAccum -= this.sampleIntervalSec;
    if (this.sampleAccum > this.sampleIntervalSec * 2) this.sampleAccum = 0;
    this.frames.push(frame);
    if (this.frames.length > this.maxFrames) {
      this.frames.shift();
    }
  }

  public enter(): boolean {
    if (this.frames.length < 2) return false;
    this.active = true;
    this.playing = true;
    this.cursor = 0;
    return true;
  }

  public exit(): void {
    this.active = false;
    this.playing = false;
  }

  public setControl(opts: {
    playing?: boolean;
    speed?: 0.25 | 0.5 | 1 | 2;
    progress?: number;
    cameraPreset?: ReplayCameraPreset;
    step?: -1 | 1;
  }): void {
    if (typeof opts.playing === 'boolean') this.playing = opts.playing;
    if (opts.speed) this.speed = opts.speed;
    if (typeof opts.progress === 'number' && this.frames.length > 1) {
      this.cursor = Math.max(0, Math.min(this.frames.length - 1, opts.progress * (this.frames.length - 1)));
    }
    if (opts.step && this.frames.length > 1) {
      this.playing = false;
      this.cursor = Math.max(0, Math.min(this.frames.length - 1, Math.round(this.cursor) + opts.step));
    }
    if (opts.cameraPreset) this.cameraPreset = opts.cameraPreset;
  }

  public getMarkers(): ReplayTimelineMarker[] {
    const n = this.frames.length;
    if (n < 12) return [];
    const markers: ReplayTimelineMarker[] = [];
    const minGap = Math.max(18, Math.floor(n / 28));
    let lastIdx = -minGap;
    for (let i = 0; i < n; i += 1) {
      if (i - lastIdx < minGap) continue;
      const f = this.frames[i];
      if (f.nitrousActive) {
        markers.push({ progress: i / (n - 1), kind: 'nos' });
        lastIdx = i;
      } else if (Math.abs(f.steer) > 0.36 && f.speedKmh > 65) {
        markers.push({ progress: i / (n - 1), kind: 'drift' });
        lastIdx = i;
      } else if (f.braking && f.speedKmh > 95) {
        markers.push({ progress: i / (n - 1), kind: 'brake' });
        lastIdx = i;
      }
      if (markers.length >= 24) break;
    }
    return markers;
  }

  public step(dt: number): ReplayFrame | null {
    if (!this.active || this.frames.length === 0) return null;
    if (this.playing) {
      this.cursor += dt * 60 * this.speed;
      if (this.cursor >= this.frames.length - 1) this.cursor = 0;
    }
    const i0 = Math.max(0, Math.min(this.frames.length - 1, Math.floor(this.cursor)));
    const i1 = Math.min(this.frames.length - 1, i0 + 1);
    const frac = this.cursor - i0;
    if (i0 === i1 || frac <= 0.0001) return this.frames[i0];
    return interpolateReplayFrame(this.frames[i0], this.frames[i1], frac);
  }

  public getHudState(): ReplayHudState | null {
    if (!this.active) return null;
    return {
      active: true,
      playing: this.playing,
      speed: this.speed,
      progress: this.frames.length > 1 ? this.cursor / (this.frames.length - 1) : 0,
      durationSec: this.frames.length / 60,
      currentSec: this.cursor / 60,
      frameCount: this.frames.length,
      cameraPreset: this.cameraPreset,
      markers: this.getMarkers(),
    };
  }
}
