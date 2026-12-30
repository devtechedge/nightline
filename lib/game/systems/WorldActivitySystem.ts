import * as THREE from 'three';
import {
  DESTRUCTIBLE_BILLBOARDS,
  DRIFT_ZONES,
  getDistrictAt,
  getGroundHeight,
  PURSUIT_BREAKERS,
  REPAIR_STATIONS,
  SPEED_TRAPS,
  STUNT_RAMPS,
} from '@/lib/data/districts';
import { RACE_EVENTS, RIVAL_MAP } from '@/lib/data/events';
import { disposeObjectTree } from '@/lib/game/vehicleMesh';
import type { PursuitDirector } from '@/lib/game/systems/PursuitDirector';
import type { ParticleSystem } from '@/lib/game/systems/ParticleSystem';
import type { CameraSystem } from '@/lib/game/systems/CameraSystem';
import type { AudioDirector } from '@/lib/game/systems/AudioDirector';
import type { TrafficSystem } from '@/lib/game/systems/TrafficSystem';
import type { InputManager } from '@/lib/game/input';
import type {
  DistrictId,
  MinimapBlip,
  OutrunDuelState,
  PursuitBreakerState,
  VehiclePhysicsState,
} from '@/lib/game/types';

export interface ActivityCallbacks {
  onCallout: (msg: string) => void;
  onBonus?: (cash: number, label: string, rep?: number) => void;
  onNearbyEventInteract: (eventId: string) => void;
  onHitStop: (durationSec: number) => void;
  onWorldProgress?: (
    kind: 'trap' | 'drift' | 'billboard' | 'ramp' | 'district',
    id: string,
  ) => void;
}

/** Local oriented bounding box check aligned to prop heading (0 faces -Z). */
export function isPointInsidePropOBB(
  px: number,
  pz: number,
  cx: number,
  cz: number,
  heading: number,
  halfWidth: number,
  halfLength: number,
): boolean {
  const dx = px - cx;
  const dz = pz - cz;
  const fwdX = -Math.sin(heading);
  const fwdZ = -Math.cos(heading);
  const rightX = Math.cos(heading);
  const rightZ = -Math.sin(heading);
  return Math.abs(dx * fwdX + dz * fwdZ) <= halfLength && Math.abs(dx * rightX + dz * rightZ) <= halfWidth;
}

/**
 * Manages open-world props and activities: Speed Traps, Drift Zones, Stunt Ramps,
 * drive-through Repair/NOS Stations (per-station cooldowns), animated tipping
 * Destructible Pursuit Breakers, OBB Billboards, district discovery, and live
 * rolling 1v1 Outrun duels.
 */
export class WorldActivitySystem {
  public breakerStates: PursuitBreakerState[] = [];
  public repairFlashTimer = 0;
  public outrunTargetName: string | null = null;
  public outrunDuel: OutrunDuelState | null = null;

  private readonly scene: THREE.Scene;
  private readonly root = new THREE.Group();
  private readonly breakerMeshes = new Map<string, { group: THREE.Group; fallProgress: number }>();
  private readonly billboardStates = new Map<string, { destroyed: boolean; mesh: THREE.Group; respawn: number }>();
  private readonly trapCooldowns = new Map<string, number>();
  private readonly rampCooldowns = new Map<string, number>();
  private readonly repairCooldowns = new Map<string, number>();
  private driftZoneScore = 0;
  private driftZoneId: string | null = null;
  private lastDistrictId: DistrictId | null = null;
  private outrunRivalSpeedMs = 0;
  private outrunCooldown = 0;

  constructor(scene: THREE.Scene) {
    this.scene = scene;
    this.scene.add(this.root);
    this.buildProps();
  }

  private buildProps(): void {
    // 1. Speed Trap radar gantries
    const trapMat = new THREE.MeshStandardMaterial({ color: 0x1e293b, roughness: 0.4, metalness: 0.75 });
    const trapGlow = new THREE.MeshBasicMaterial({ color: 0x38bdf8 });
    for (const tr of SPEED_TRAPS) {
      const g = new THREE.Group();
      const pL = new THREE.Mesh(new THREE.BoxGeometry(0.45, 7.2, 0.45), trapMat);
      pL.position.set(-10.2, 3.6, 0);
      const pR = new THREE.Mesh(new THREE.BoxGeometry(0.45, 7.2, 0.45), trapMat);
      pR.position.set(10.2, 3.6, 0);
      const bar = new THREE.Mesh(new THREE.BoxGeometry(21, 0.55, 0.55), trapMat);
      bar.position.set(0, 7.2, 0);
      const led = new THREE.Mesh(new THREE.BoxGeometry(19, 0.16, 0.62), trapGlow);
      led.position.set(0, 7.2, 0);
      g.add(pL, pR, bar, led);
      g.position.set(tr.x, getGroundHeight(tr.x, tr.z), tr.z);
      g.rotation.y = tr.heading;
      this.root.add(g);
    }

    // 2. Stunt Ramps
    const rampMat = new THREE.MeshStandardMaterial({ color: 0x334155, roughness: 0.5, metalness: 0.4 });
    const rampStripe = new THREE.MeshBasicMaterial({ color: 0xf59e0b });
    for (const rp of STUNT_RAMPS) {
      const g = new THREE.Group();
      const wedge = new THREE.Mesh(new THREE.BoxGeometry(rp.width, 0.35, rp.length), rampMat);
      wedge.rotation.x = Math.atan2(rp.height, rp.length);
      wedge.position.y = rp.height * 0.42;
      const lip = new THREE.Mesh(new THREE.BoxGeometry(rp.width + 0.1, 0.25, 0.35), rampStripe);
      lip.position.set(0, rp.height * 0.85, -rp.length * 0.46);
      g.add(wedge, lip);
      g.position.set(rp.x, getGroundHeight(rp.x, rp.z), rp.z);
      g.rotation.y = rp.heading;
      this.root.add(g);
    }

    // 3. Drive-through Repair & NOS Stations
    const repCanopyMat = new THREE.MeshStandardMaterial({ color: 0x0f172a, roughness: 0.35, metalness: 0.7 });
    const repGlow = new THREE.MeshBasicMaterial({ color: 0x10b981 });
    for (const st of REPAIR_STATIONS) {
      const g = new THREE.Group();
      const pad = new THREE.Mesh(
        new THREE.RingGeometry(4.2, 5.2, 28),
        new THREE.MeshBasicMaterial({ color: 0x10b981, transparent: true, opacity: 0.55, side: THREE.DoubleSide }),
      );
      pad.rotation.x = -Math.PI / 2;
      pad.position.y = 0.08;
      const canopy = new THREE.Mesh(new THREE.BoxGeometry(10, 0.45, 7), repCanopyMat);
      canopy.position.set(0, 5.4, 0);
      const trim = new THREE.Mesh(new THREE.BoxGeometry(10.1, 0.18, 7.1), repGlow);
      trim.position.set(0, 5.15, 0);
      for (const sx of [-4.6, 4.6]) {
        const col = new THREE.Mesh(new THREE.BoxGeometry(0.45, 5.4, 0.45), repCanopyMat);
        col.position.set(sx, 2.7, 0);
        g.add(col);
      }
      g.add(pad, canopy, trim);
      g.position.set(st.x, getGroundHeight(st.x, st.z), st.z);
      g.rotation.y = st.heading;
      this.root.add(g);
    }

    // 4. Destructible Pursuit Breakers (tip over smoothly on collapse)
    const pbMat = new THREE.MeshStandardMaterial({ color: 0x475569, roughness: 0.45, metalness: 0.72 });
    const pbAmber = new THREE.MeshBasicMaterial({ color: 0xf97316 });
    this.breakerStates = PURSUIT_BREAKERS.map((pb) => {
      const g = new THREE.Group();
      const leftLeg = new THREE.Mesh(new THREE.BoxGeometry(0.75, 9, 0.75), pbMat);
      leftLeg.position.set(-9.5, 4.5, 0);
      const rightLeg = new THREE.Mesh(new THREE.BoxGeometry(0.75, 9, 0.75), pbMat);
      rightLeg.position.set(9.5, 4.5, 0);
      const truss = new THREE.Mesh(new THREE.BoxGeometry(20, 1.35, 1.5), pbMat);
      truss.position.set(0, 9.2, 0);
      const beacon = new THREE.Mesh(new THREE.BoxGeometry(18, 0.25, 1.65), pbAmber);
      beacon.position.set(0, 8.6, 0);
      const ring = new THREE.Mesh(
        new THREE.RingGeometry(5.5, 6.4, 24),
        new THREE.MeshBasicMaterial({ color: 0xf97316, transparent: true, opacity: 0.35, side: THREE.DoubleSide }),
      );
      ring.rotation.x = -Math.PI / 2;
      ring.position.y = 0.09;
      g.add(leftLeg, rightLeg, truss, beacon, ring);
      g.position.set(pb.x, getGroundHeight(pb.x, pb.z), pb.z);
      this.root.add(g);
      this.breakerMeshes.set(pb.id, { group: g, fallProgress: 0 });
      return { id: pb.id, x: pb.x, z: pb.z, blastRadius: pb.blastRadius, collapsed: false, respawnTimer: 0 };
    });

    // 5. Destructible Bonus Billboards
    const bbFrameMat = new THREE.MeshStandardMaterial({ color: 0x1e293b, roughness: 0.5, metalness: 0.7 });
    const bbPanelMat = new THREE.MeshBasicMaterial({ color: 0xe879f9 });
    for (const bb of DESTRUCTIBLE_BILLBOARDS) {
      const g = new THREE.Group();
      const post = new THREE.Mesh(new THREE.BoxGeometry(0.35, 3.6, 0.35), bbFrameMat);
      post.position.y = 1.8;
      const sign = new THREE.Mesh(new THREE.BoxGeometry(5.6, 2.2, 0.24), bbPanelMat);
      sign.position.y = 2.6;
      g.add(post, sign);
      g.position.set(bb.x, getGroundHeight(bb.x, bb.z), bb.z);
      g.rotation.y = bb.heading;
      this.root.add(g);
      this.billboardStates.set(bb.id, { destroyed: false, mesh: g, respawn: 0 });
    }
  }

  public getCollapsedBreakerZones(): { x: number; z: number; radius: number }[] {
    const out: { x: number; z: number; radius: number }[] = [];
    for (const pb of this.breakerStates) {
      if (pb.collapsed) out.push({ x: pb.x, z: pb.z, radius: 58 });
    }
    return out;
  }

  public tickTimers(dt: number): void {
    if (this.repairFlashTimer > 0) this.repairFlashTimer -= dt;
    if (this.outrunCooldown > 0) this.outrunCooldown -= dt;
    for (const [id, t] of this.repairCooldowns.entries()) {
      if (t <= dt) this.repairCooldowns.delete(id);
      else this.repairCooldowns.set(id, t - dt);
    }
  }

  public update(opts: {
    dt: number;
    physics: VehiclePhysicsState;
    inEvent: boolean;
    honkOrFlash: boolean;
    pursuit: PursuitDirector;
    particles: ParticleSystem;
    cam: CameraSystem;
    audio: AudioDirector;
    traffic: TrafficSystem;
    input: InputManager;
    cb: ActivityCallbacks;
  }): void {
    const { dt, physics, inEvent, honkOrFlash, pursuit, particles, cam, audio, traffic, input, cb } = opts;
    const px = physics.x;
    const pz = physics.z;

    // District discovery tracking
    const currentDist = getDistrictAt(px, pz);
    if (this.lastDistrictId !== currentDist.id) {
      this.lastDistrictId = currentDist.id;
      cb.onWorldProgress?.('district', currentDist.id);
    }

    // Speed Traps
    for (const tr of SPEED_TRAPS) {
      const cd = this.trapCooldowns.get(tr.id) ?? 0;
      if (cd > 0) {
        this.trapCooldowns.set(tr.id, cd - dt);
        continue;
      }
      if (isPointInsidePropOBB(px, pz, tr.x, tr.z, tr.heading, 11.2, 4.5) && physics.speedKmh > 120) {
        this.trapCooldowns.set(tr.id, 12);
        const speed = Math.round(physics.speedKmh);
        const beat = speed >= tr.targetKmh;
        cb.onCallout(
          beat ? `SPEED TRAP: ${speed} km/h! +$${tr.rewardCash.toLocaleString()}` : `TRAP: ${speed} / ${tr.targetKmh} km/h`,
        );
        if (beat) {
          audio.playResultCue(true);
          cb.onBonus?.(tr.rewardCash, `${tr.name} Trap`);
          cb.onWorldProgress?.('trap', tr.id);
        } else {
          audio.playCountdownBeep(false);
        }
      }
    }

    // Drift Zones
    let insideDz: (typeof DRIFT_ZONES)[number] | null = null;
    for (const dz of DRIFT_ZONES) {
      if (Math.hypot(px - dz.x, pz - dz.z) < dz.radius) {
        insideDz = dz;
        break;
      }
    }
    if (insideDz) {
      if (this.driftZoneId !== insideDz.id) {
        this.driftZoneId = insideDz.id;
        this.driftZoneScore = 0;
      }
      if (physics.isDrifting) this.driftZoneScore += physics.speedKmh * 9 * dt;
    } else if (this.driftZoneId) {
      const finished = DRIFT_ZONES.find((z) => z.id === this.driftZoneId);
      if (finished && this.driftZoneScore >= finished.targetScore) {
        audio.playResultCue(true);
        cb.onCallout(`DRIFT ZONE CLEARED: ${Math.round(this.driftZoneScore)} pts! +$${finished.rewardCash}`);
        cb.onBonus?.(finished.rewardCash, finished.name);
        cb.onWorldProgress?.('drift', finished.id);
      }
      this.driftZoneId = null;
      this.driftZoneScore = 0;
    }

    // Stunt Ramps (OBB aligned check)
    for (const rp of STUNT_RAMPS) {
      const cd = this.rampCooldowns.get(rp.id) ?? 0;
      if (cd > 0) {
        this.rampCooldowns.set(rp.id, cd - dt);
        continue;
      }
      if (
        isPointInsidePropOBB(px, pz, rp.x, rp.z, rp.heading, rp.width * 0.58, rp.length * 0.55) &&
        physics.grounded &&
        physics.speedKmh > 75
      ) {
        this.rampCooldowns.set(rp.id, 4);
        physics.vy = Math.min(18, 6.5 + physics.speedMs * 0.22);
        physics.grounded = false;
        cam.addTrauma(0.28);
        cb.onCallout(`STUNT AIR: ${rp.name}! +$${rp.rewardCash}`);
        cb.onBonus?.(rp.rewardCash, rp.name);
        cb.onWorldProgress?.('ramp', rp.id);
      }
    }

    // Per-station Repair & NOS Stations
    for (const st of REPAIR_STATIONS) {
      if ((this.repairCooldowns.get(st.id) ?? 0) > 0) continue;
      if (Math.hypot(px - st.x, pz - st.z) < 8.8) {
        physics.damage = 0;
        physics.nitrous = 1.0;
        physics.tirePunctureTimer = 0;
        this.repairCooldowns.set(st.id, 18);
        this.repairFlashTimer = 0.85;
        audio.playResultCue(true);
        cb.onCallout(`${st.name}: Repaired & NOS refilled!`);
        break;
      }
    }

    // Destructible Pursuit Breakers with animated tipping collapse physics
    for (const pb of this.breakerStates) {
      const entry = this.breakerMeshes.get(pb.id);
      if (pb.collapsed) {
        pb.respawnTimer -= dt;
        if (entry) {
          entry.fallProgress = Math.min(1, entry.fallProgress + dt * 2.8);
          const ease = 1 - (1 - entry.fallProgress) * (1 - entry.fallProgress);
          entry.group.rotation.z = ease * 1.18;
          entry.group.position.y = getGroundHeight(pb.x, pb.z) - ease * 2.4;
        }
        if (pb.respawnTimer <= 0) {
          pb.collapsed = false;
          if (entry) {
            entry.fallProgress = 0;
            entry.group.rotation.z = 0;
            entry.group.position.y = getGroundHeight(pb.x, pb.z);
            entry.group.visible = true;
          }
        }
        continue;
      }
      if (Math.hypot(px - pb.x, pz - pb.z) < 8.8 && physics.speedKmh > 55) {
        pb.collapsed = true;
        pb.respawnTimer = 45;
        if (entry) entry.fallProgress = 0.08;
        particles.emitDebrisBurst(pb.x, 4.5, pb.z, 22, 0x94a3b8);
        particles.emitSparks(pb.x, 3, pb.z, 14, 0xf97316);
        cam.addTrauma(0.75);
        cb.onHitStop(0.22);
        input.triggerRumble(0.85, 1.0, 240);
        audio.playCollision(28);
        const disabled = pursuit.triggerBreaker(pb.x, pb.z, pb.blastRadius);
        const bonus = Math.max(800, disabled * 1500);
        cb.onCallout(`PURSUIT BREAKER! ${disabled > 0 ? `${disabled} cops wrecked` : 'Structure down'} +$${bonus}`);
        cb.onBonus?.(bonus, 'Pursuit Breaker');
      }
    }

    // Destructible Bonus Billboards (OBB aligned check)
    for (const bb of DESTRUCTIBLE_BILLBOARDS) {
      const st = this.billboardStates.get(bb.id);
      if (!st) continue;
      if (st.destroyed) {
        st.respawn -= dt;
        if (st.respawn <= 0) {
          st.destroyed = false;
          st.mesh.visible = true;
        }
        continue;
      }
      if (isPointInsidePropOBB(px, pz, bb.x, bb.z, bb.heading, 4.2, 3.0) && physics.speedKmh > 40) {
        st.destroyed = true;
        st.respawn = 60;
        st.mesh.visible = false;
        particles.emitDebrisBurst(bb.x, 2.5, bb.z, 14, 0xe879f9);
        audio.playCollision(16);
        cam.addTrauma(0.32);
        cb.onCallout(`SMASH BILLBOARD! +$${bb.rewardCash}`);
        cb.onBonus?.(bb.rewardCash, 'Billboard Smash');
        cb.onWorldProgress?.('billboard', bb.id);
      }
    }

    // Rolling Open-World 1v1 Outrun Duel (+300m to win / -300m to lose)
    if (inEvent) {
      this.outrunDuel = null;
      this.outrunTargetName = null;
      return;
    }

    if (this.outrunDuel?.active) {
      this.outrunDuel.timeElapsed += dt;
      // Rival adapts smoothly toward competitive cruising pace so high-speed driving wins
      const targetRivalMs = Math.max(38, Math.min(72, 46 + this.outrunDuel.timeElapsed * 0.45));
      this.outrunRivalSpeedMs += (targetRivalMs - this.outrunRivalSpeedMs) * Math.min(1, dt * 1.4);
      const relMs = physics.speedMs - this.outrunRivalSpeedMs;
      this.outrunDuel.distanceDeltaM += relMs * dt;
      this.outrunDuel.leading = this.outrunDuel.distanceDeltaM >= 0;

      if (this.outrunDuel.distanceDeltaM >= this.outrunDuel.targetDistanceM) {
        const cash = this.outrunDuel.rewardCash;
        const rep = this.outrunDuel.rewardRep;
        const name = this.outrunDuel.rivalName;
        this.outrunDuel = null;
        this.outrunCooldown = 8;
        audio.playResultCue(true);
        cb.onCallout(`OUTRUN WON vs ${name}! +$${cash.toLocaleString()} / +${rep} REP`);
        cb.onBonus?.(cash, `Outrun vs ${name}`, rep);
      } else if (this.outrunDuel.distanceDeltaM <= -this.outrunDuel.targetDistanceM) {
        const name = this.outrunDuel.rivalName;
        this.outrunDuel = null;
        this.outrunCooldown = 8;
        audio.playResultCue(false);
        cb.onCallout(`OUTRUN LOST to ${name}. Gap exceeded 300m.`);
      }
      return;
    }

    this.outrunTargetName = null;
    if (this.outrunCooldown <= 0 && traffic.cars.length > 0) {
      for (const tc of traffic.cars) {
        if (Math.hypot(px - tc.x, pz - tc.z) < 24 && tc.currentSpeed > 8) {
          const rivals = Object.values(RIVAL_MAP);
          const rival = rivals[Math.abs(Math.floor(tc.x + tc.z)) % rivals.length];
          this.outrunTargetName = rival.callsign;
          if (honkOrFlash) {
            this.outrunRivalSpeedMs = Math.max(32, physics.speedMs * 0.92);
            this.outrunDuel = {
              active: true,
              rivalName: rival.callsign,
              rivalVehicleId: rival.vehicleId,
              distanceDeltaM: 0,
              targetDistanceM: 300,
              timeElapsed: 0,
              rewardCash: 2800,
              rewardRep: 180,
              leading: true,
            };
            audio.playCountdownBeep(true);
            cb.onCallout(`OUTRUN LIVE vs ${rival.callsign}! Pull +300m ahead!`);
          }
          break;
        }
      }
    }
  }

  public appendMinimapBlips(blips: MinimapBlip[], inEvent: boolean, heatLevel: number): void {
    if (!inEvent) {
      for (const ev of RACE_EVENTS) {
        blips.push({
          x: ev.startPos.x,
          z: ev.startPos.z,
          type: 'event',
          color: ev.type === 'extraction' ? '#f43f5e' : ev.type === 'drift' ? '#e879f9' : '#22d3ee',
        });
      }
      for (const st of REPAIR_STATIONS) {
        const cooling = (this.repairCooldowns.get(st.id) ?? 0) > 0;
        blips.push({ x: st.x, z: st.z, type: 'repair', color: cooling ? '#475569' : '#10b981' });
      }
      for (const tr of SPEED_TRAPS) {
        blips.push({ x: tr.x, z: tr.z, type: 'trap', color: '#38bdf8' });
      }
    }
    if (heatLevel > 0) {
      for (const pb of this.breakerStates) {
        if (!pb.collapsed) blips.push({ x: pb.x, z: pb.z, type: 'breaker', color: '#f97316' });
      }
    }
  }

  public dispose(): void {
    this.scene.remove(this.root);
    disposeObjectTree(this.root);
    this.breakerMeshes.clear();
    this.billboardStates.clear();
  }
}
