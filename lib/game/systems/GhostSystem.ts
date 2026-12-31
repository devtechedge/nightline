import * as THREE from 'three';
import { loadGhostRun, saveGhostRun, type StoredGhostRun } from '@/lib/game/idb';
import { buildVehicleMesh, type VehicleRig } from '@/lib/game/vehicleMesh';
import { getVehicleSpec } from '@/lib/data/vehicles';
import { createDefaultCustomization } from '@/lib/data/upgrades';
import type { GhostFrame, RaceEventDef, VehiclePhysicsState } from '@/lib/game/types';

function lerpAngle(a: number, b: number, t: number): number {
  let diff = b - a;
  while (diff > Math.PI) diff -= Math.PI * 2;
  while (diff < -Math.PI) diff += Math.PI * 2;
  return a + diff * t;
}

/** Pure ghost keyframe interpolation at timestamp `timeSec`. */
export function sampleGhostAtTime(frames: readonly GhostFrame[], timeSec: number): GhostFrame | null {
  if (frames.length === 0) return null;
  if (frames.length === 1 || timeSec <= frames[0].t) return frames[0];
  const last = frames[frames.length - 1];
  if (timeSec >= last.t) return last;

  let lo = 0;
  let hi = frames.length - 1;
  while (lo + 1 < hi) {
    const mid = (lo + hi) >> 1;
    if (frames[mid].t <= timeSec) lo = mid;
    else hi = mid;
  }
  const a = frames[lo];
  const b = frames[hi];
  const span = Math.max(0.0001, b.t - a.t);
  const t = Math.max(0, Math.min(1, (timeSec - a.t) / span));
  return {
    t: timeSec,
    x: a.x + (b.x - a.x) * t,
    y: a.y + (b.y - a.y) * t,
    z: a.z + (b.z - a.z) * t,
    heading: lerpAngle(a.heading, b.heading, t),
  };
}

/** Signed delta in milliseconds relative to a ghost frame (negative = player ahead). */
export function computeGhostDeltaMs(
  px: number,
  pz: number,
  pHeading: number,
  pSpeedMs: number,
  gf: GhostFrame,
): number {
  const dGhost = Math.hypot(px - gf.x, pz - gf.z);
  const ahead = (px - gf.x) * -Math.sin(pHeading) + (pz - gf.z) * -Math.cos(pHeading);
  return Math.round(((ahead >= 0 ? -1 : 1) * dGhost * 1000) / Math.max(12, pSpeedMs));
}

/** Compact JSON round-trip serializer for ghost runs with validation. */
export function serializeGhostRun(run: StoredGhostRun): string {
  return JSON.stringify({
    eventId: run.eventId,
    vehicleId: run.vehicleId,
    timeSec: run.timeSec,
    score: run.score,
    savedAt: run.savedAt,
    frames: run.frames.map((f) => ({
      t: Number(f.t.toFixed(3)),
      x: Number(f.x.toFixed(2)),
      y: Number(f.y.toFixed(2)),
      z: Number(f.z.toFixed(2)),
      heading: Number(f.heading.toFixed(4)),
    })),
  });
}

export function deserializeGhostRun(json: string): StoredGhostRun | null {
  try {
    const parsed: unknown = JSON.parse(json);
    if (!parsed || typeof parsed !== 'object') return null;
    const obj = parsed as Record<string, unknown>;
    if (
      typeof obj.eventId !== 'string' ||
      typeof obj.vehicleId !== 'string' ||
      typeof obj.timeSec !== 'number' ||
      !Array.isArray(obj.frames)
    ) {
      return null;
    }
    const frames: GhostFrame[] = [];
    for (const item of obj.frames) {
      if (!item || typeof item !== 'object') continue;
      const f = item as Record<string, unknown>;
      if (
        typeof f.t === 'number' &&
        typeof f.x === 'number' &&
        typeof f.y === 'number' &&
        typeof f.z === 'number' &&
        typeof f.heading === 'number'
      ) {
        frames.push({ t: f.t, x: f.x, y: f.y, z: f.z, heading: f.heading });
      }
    }
    if (frames.length === 0) return null;
    return {
      eventId: obj.eventId,
      vehicleId: obj.vehicleId,
      timeSec: obj.timeSec,
      score: typeof obj.score === 'number' ? obj.score : 0,
      savedAt: typeof obj.savedAt === 'string' ? obj.savedAt : new Date().toISOString(),
      frames,
    };
  } catch {
    return null;
  }
}

export async function exportGhostRunJson(eventId: string): Promise<string | null> {
  const run = await loadGhostRun(eventId);
  if (!run) return null;
  return serializeGhostRun(run);
}

export async function importGhostRunJson(
  json: string,
): Promise<{ ok: true; run: StoredGhostRun } | { ok: false; error: string }> {
  const run = deserializeGhostRun(json);
  if (!run) return { ok: false, error: 'Invalid ghost JSON payload.' };
  await saveGhostRun(run);
  return { ok: true, run };
}

/**
 * Manages Personal Best ghost recording, IndexedDB persistence, and translucent
 * 3D ghost rig playback for time-trial, drift, and drag events.
 */
export class GhostSystem {
  public recording: GhostFrame[] = [];
  public playback: GhostFrame[] = [];
  public bestTimeSec = Infinity;
  public deltaMs: number | null = null;

  private readonly scene: THREE.Scene;
  private rig: VehicleRig | null = null;
  private sampleAccum = 0;
  private activeLoadToken = 0;

  constructor(scene: THREE.Scene) {
    this.scene = scene;
  }

  public resetRecording(): void {
    this.recording = [];
    this.sampleAccum = 0;
    this.deltaMs = null;
  }

  public clear(): void {
    this.activeLoadToken += 1;
    if (this.rig) {
      this.scene.remove(this.rig.root);
      this.rig.dispose();
      this.rig = null;
    }
    this.playback = [];
    this.bestTimeSec = Infinity;
    this.deltaMs = null;
    this.recording = [];
    this.sampleAccum = 0;
  }

  public loadForEvent(event: RaceEventDef, isStillActive: (eventId: string) => boolean): void {
    this.clear();
    if (event.type !== 'time-trial' && event.type !== 'drift' && event.type !== 'drag') return;
    const token = ++this.activeLoadToken;
    loadGhostRun(event.id)
      .then((run) => {
        if (token !== this.activeLoadToken || !run || !isStillActive(event.id) || run.frames.length < 4) {
          return;
        }
        this.playback = run.frames;
        this.bestTimeSec = run.timeSec;
        const gSpec = getVehicleSpec(run.vehicleId);
        const gCustom = createDefaultCustomization(gSpec);
        gCustom.paintColor = '#22d3ee';
        gCustom.paintAccent = '#e0f2fe';
        gCustom.neonEnabled = true;
        this.rig = buildVehicleMesh(gSpec, gCustom, { hideBeams: true });
        this.rig.bodyPaintMat.transparent = true;
        this.rig.bodyPaintMat.opacity = 0.42;
        this.scene.add(this.rig.root);
      })
      .catch(() => {});
  }

  public step(dt: number, raceTimer: number, physics: VehiclePhysicsState): void {
    this.sampleAccum += dt;
    if (this.sampleAccum >= 0.08) {
      this.sampleAccum = 0;
      this.recording.push({
        t: raceTimer,
        x: physics.x,
        y: physics.y,
        z: physics.z,
        heading: physics.heading,
      });
    }
    if (this.rig && this.playback.length > 1) {
      const gf = sampleGhostAtTime(this.playback, raceTimer);
      if (gf) {
        this.rig.root.position.set(gf.x, gf.y, gf.z);
        this.rig.root.rotation.y = gf.heading;
        this.deltaMs = computeGhostDeltaMs(physics.x, physics.z, physics.heading, physics.speedMs, gf);
      }
    }
  }

  public maybePersist(
    event: RaceEventDef,
    vehicleId: string,
    finishTimeSec: number,
    score: number,
    busted?: boolean,
  ): void {
    if (
      (event.type === 'time-trial' || event.type === 'drift' || event.type === 'drag') &&
      !busted &&
      this.recording.length >= 6 &&
      finishTimeSec < this.bestTimeSec
    ) {
      saveGhostRun({
        eventId: event.id,
        vehicleId,
        timeSec: finishTimeSec,
        score,
        savedAt: new Date().toISOString(),
        frames: this.recording.slice(0, 900),
      }).catch(() => {});
    }
  }
}
