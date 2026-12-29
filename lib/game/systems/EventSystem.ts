import * as THREE from 'three';
import { AiRacerState, createAiRacer, stepAiRacer } from '@/lib/game/ai';
import { bankPendingDriftScore, createInitialDragState, stepDragRace, type ColliderAABB } from '@/lib/game/physics';
import { evaluateRaceResult } from '@/lib/game/progression';
import { buildVehicleMesh, disposeObjectTree, type VehicleRig } from '@/lib/game/vehicleMesh';
import { getVehicleSpec } from '@/lib/data/vehicles';
import { createDefaultCustomization } from '@/lib/data/upgrades';
import { RIVAL_MAP } from '@/lib/data/events';
import type { SpatialHashGrid } from '@/lib/game/spatialHash';
import type { AudioDirector } from '@/lib/game/systems/AudioDirector';
import type { CameraSystem } from '@/lib/game/systems/CameraSystem';
import type { DamageAndFxSystem } from '@/lib/game/systems/DamageAndFxSystem';
import type { GhostSystem } from '@/lib/game/systems/GhostSystem';
import type { PursuitDirector } from '@/lib/game/systems/PursuitDirector';
import type { TrafficSystem } from '@/lib/game/systems/TrafficSystem';
import type {
  DifficultyLevel,
  DragState,
  ExtractionState,
  MinimapBlip,
  RaceEventDef,
  RaceResultSnapshot,
  SaveDataV1,
  VehiclePhysicsState,
  WeatherMode,
} from '@/lib/game/types';

const _dummy = new THREE.Object3D();
const _color = new THREE.Color();

/**
 * Manages active race event lifecycle, checkpoint gates, diegetic GPS racing
 * line ribbon, AI rival rigs, drag staging, extraction beacons, and result evaluation.
 */
export class EventSystem {
  public activeEvent: RaceEventDef | null = null;
  public eventCountdown = 0;
  public raceTimer = 0;
  public playerCheckpoint = 0;
  public playerLap = 1;
  public racePeakSpeed = 0;
  public dragState: DragState | null = null;
  public extractionState: ExtractionState | null = null;
  public aiRacers: AiRacerState[] = [];

  private readonly scene: THREE.Scene;
  private readonly aiRigs = new Map<string, VehicleRig>();
  private readonly gatesGroup = new THREE.Group();
  private checkpointGate!: THREE.Group;
  private nextCheckpointGate!: THREE.Group;
  private racingLineMesh!: THREE.InstancedMesh;
  private cornerChevronGroup!: THREE.Group;
  private lockupBeacon!: THREE.Group;
  private extractBeacon!: THREE.Group;

  private lastBeepSec = 4;
  private dragStartX = 0;
  private dragStartZ = 0;
  private dragOpponentTime = 11.8;

  constructor(scene: THREE.Scene) {
    this.scene = scene;
    this.scene.add(this.gatesGroup);
    this.buildGates();
  }

  private buildGates(): void {
    this.checkpointGate = new THREE.Group();
    const archMat = new THREE.MeshBasicMaterial({ color: 0x22d3ee, transparent: true, opacity: 0.82 });
    const leftPost = new THREE.Mesh(new THREE.BoxGeometry(0.8, 11, 0.8), archMat);
    leftPost.position.set(-10.5, 5.5, 0);
    const rightPost = new THREE.Mesh(new THREE.BoxGeometry(0.8, 11, 0.8), archMat);
    rightPost.position.set(10.5, 5.5, 0);
    const topBar = new THREE.Mesh(new THREE.BoxGeometry(22, 0.9, 0.9), archMat);
    topBar.position.set(0, 11, 0);
    const pad = new THREE.Mesh(
      new THREE.RingGeometry(4.5, 6.2, 32),
      new THREE.MeshBasicMaterial({ color: 0x22d3ee, transparent: true, opacity: 0.45, side: THREE.DoubleSide }),
    );
    pad.rotation.x = -Math.PI / 2;
    pad.position.y = 0.14;
    this.checkpointGate.add(leftPost, rightPost, topBar, pad);
    this.checkpointGate.visible = false;
    this.gatesGroup.add(this.checkpointGate);

    this.nextCheckpointGate = new THREE.Group();
    const nMat = new THREE.MeshBasicMaterial({ color: 0xf59e0b, transparent: true, opacity: 0.45 });
    const nLeft = new THREE.Mesh(new THREE.BoxGeometry(0.6, 8.5, 0.6), nMat);
    nLeft.position.set(-10.5, 4.25, 0);
    const nRight = new THREE.Mesh(new THREE.BoxGeometry(0.6, 8.5, 0.6), nMat);
    nRight.position.set(10.5, 4.25, 0);
    const nTop = new THREE.Mesh(new THREE.BoxGeometry(22, 0.6, 0.6), nMat);
    nTop.position.set(0, 8.5, 0);
    this.nextCheckpointGate.add(nLeft, nRight, nTop);
    this.nextCheckpointGate.visible = false;
    this.gatesGroup.add(this.nextCheckpointGate);

    const chevShape = new THREE.Shape();
    chevShape.moveTo(0, 1.9);
    chevShape.lineTo(1.75, -0.5);
    chevShape.lineTo(1.05, -1.25);
    chevShape.lineTo(0, 0.25);
    chevShape.lineTo(-1.05, -1.25);
    chevShape.lineTo(-1.75, -0.5);
    chevShape.closePath();
    const chevGeo = new THREE.ShapeGeometry(chevShape);
    chevGeo.rotateX(-Math.PI / 2);
    this.racingLineMesh = new THREE.InstancedMesh(
      chevGeo,
      new THREE.MeshBasicMaterial({
        color: 0xffffff,
        transparent: true,
        opacity: 0.72,
        depthWrite: false,
        side: THREE.DoubleSide,
      }),
      60,
    );
    this.racingLineMesh.visible = false;
    this.racingLineMesh.frustumCulled = false;
    this.gatesGroup.add(this.racingLineMesh);

    this.cornerChevronGroup = new THREE.Group();
    const boardMat = new THREE.MeshBasicMaterial({ color: 0xf59e0b, side: THREE.DoubleSide });
    const postMat = new THREE.MeshStandardMaterial({ color: 0x1e293b, roughness: 0.6 });
    for (let i = 0; i < 5; i++) {
      const panel = new THREE.Group();
      const post = new THREE.Mesh(new THREE.BoxGeometry(0.18, 2.2, 0.18), postMat);
      post.position.y = 1.1;
      const sign = new THREE.Mesh(new THREE.BoxGeometry(2.6, 1.1, 0.12), boardMat);
      sign.position.y = 1.8;
      panel.add(post, sign);
      panel.position.set((i - 2) * 3.6, 0, 0);
      this.cornerChevronGroup.add(panel);
    }
    this.cornerChevronGroup.visible = false;
    this.gatesGroup.add(this.cornerChevronGroup);

    this.lockupBeacon = new THREE.Group();
    const lBeam = new THREE.Mesh(
      new THREE.CylinderGeometry(1.5, 4.5, 46, 12, 1, true),
      new THREE.MeshBasicMaterial({ color: 0xf43f5e, transparent: true, opacity: 0.24, side: THREE.DoubleSide, depthWrite: false }),
    );
    lBeam.position.y = 23;
    const lRing = new THREE.Mesh(new THREE.TorusGeometry(6.5, 0.35, 8, 32), new THREE.MeshBasicMaterial({ color: 0xf43f5e }));
    lRing.rotation.x = Math.PI / 2;
    lRing.position.y = 0.25;
    this.lockupBeacon.add(lBeam, lRing);
    this.lockupBeacon.visible = false;
    this.gatesGroup.add(this.lockupBeacon);

    this.extractBeacon = new THREE.Group();
    const eBeam = new THREE.Mesh(
      new THREE.CylinderGeometry(1.5, 4.5, 50, 12, 1, true),
      new THREE.MeshBasicMaterial({ color: 0x10b981, transparent: true, opacity: 0.28, side: THREE.DoubleSide, depthWrite: false }),
    );
    eBeam.position.y = 25;
    const eRing = new THREE.Mesh(new THREE.TorusGeometry(7.2, 0.4, 8, 32), new THREE.MeshBasicMaterial({ color: 0x10b981 }));
    eRing.rotation.x = Math.PI / 2;
    eRing.position.y = 0.25;
    this.extractBeacon.add(eBeam, eRing);
    this.extractBeacon.visible = false;
    this.gatesGroup.add(this.extractBeacon);
  }

  public isCarLocked(): boolean {
    return (
      this.eventCountdown > 0 ||
      (this.dragState !== null && (this.dragState.phase === 'staging' || this.dragState.phase === 'countdown'))
    );
  }

  public applyWeather(weather: WeatherMode, fx: DamageAndFxSystem): void {
    for (const rig of this.aiRigs.values()) fx.applyRigLighting(rig, weather);
  }

  public start(opts: {
    event: RaceEventDef;
    weather: WeatherMode;
    eventMarkers: Map<string, THREE.Group>;
    pursuit: PursuitDirector;
    ghost: GhostSystem;
    fx: DamageAndFxSystem;
  }): void {
    const { event, weather, eventMarkers, pursuit, ghost, fx } = opts;
    this.activeEvent = event;
    this.clearAiRacers();
    this.eventCountdown = event.type === 'drag' ? 0 : 3.0;
    this.lastBeepSec = 3;
    for (const marker of eventMarkers.values()) marker.visible = false;
    this.raceTimer = 0;
    this.playerCheckpoint = 0;
    this.playerLap = 1;
    this.racePeakSpeed = 0;
    this.dragState = event.type === 'drag' ? createInitialDragState() : null;
    this.extractionState = null;

    ghost.loadForEvent(event, (id) => this.activeEvent?.id === id);

    if (event.type === 'drag') {
      this.dragStartX = event.startPos.x;
      this.dragStartZ = event.startPos.z;
      this.dragOpponentTime = Math.max(9.2, (event.targetTime ?? 11.8) + (Math.random() - 0.5) * 0.8);
    }

    if (event.type === 'interception') {
      pursuit.resetWithHeat(270);
    }

    if (event.type === 'extraction') {
      const lockup = event.checkpoints[0] ?? { x: -480, z: 480 };
      const extract = event.extractionPoint ?? { x: 480, z: -480 };
      this.extractionState = {
        active: true,
        phase: 'locate',
        timeRemaining: event.targetTime ?? 110,
        targetVehicleId: event.extractionVehicleId ?? 'solstice-h9',
        lockupPos: lockup,
        extractionPos: extract,
        recovered: false,
        rivalDistanceM: 90,
      };
      this.lockupBeacon.position.set(lockup.x, 0, lockup.z);
      this.lockupBeacon.visible = true;
      this.extractBeacon.position.set(extract.x, 0, extract.z);
      this.extractBeacon.visible = false;
      pursuit.resetWithHeat(180);
    } else {
      this.lockupBeacon.visible = false;
      this.extractBeacon.visible = false;
    }

    if (event.type === 'circuit' || event.type === 'sprint' || event.type === 'rival' || event.type === 'drag') {
      const rival = event.rivalId ? RIVAL_MAP[event.rivalId] : null;
      const count = event.type === 'rival' || event.type === 'drag' ? 1 : 3;
      const fallbackRivals = Object.values(RIVAL_MAP);
      const fwdX = -Math.sin(event.startHeading);
      const fwdZ = -Math.cos(event.startHeading);
      const rightX = Math.cos(event.startHeading);
      const rightZ = -Math.sin(event.startHeading);
      const gridOffsets: [number, number][] = [
        [4.4, 8.5],
        [-4.4, 8.5],
        [4.4, 0.5],
      ];
      for (let i = 0; i < count; i++) {
        const rv = i === 0 && rival ? rival : fallbackRivals[(i + event.week) % fallbackRivals.length];
        const vSpec = getVehicleSpec(rv.vehicleId);
        const sideOffset = event.type === 'drag' ? 5.6 : gridOffsets[i]?.[0] ?? 4.4;
        const fwdOffset = event.type === 'drag' ? 0 : gridOffsets[i]?.[1] ?? 8.5;
        const rx = event.startPos.x + rightX * sideOffset + fwdX * fwdOffset;
        const rz = event.startPos.z + rightZ * sideOffset + fwdZ * fwdOffset;
        const maxSpd = Math.max(210, vSpec.handling.maxSpeedKmh * (0.82 + event.week * 0.04));
        const racer = createAiRacer(
          `ai-${i}-${rv.id}`,
          rv.callsign,
          rv.vehicleId,
          rv.color,
          rv.accent,
          rv.personality,
          rx,
          rz,
          event.startHeading,
          maxSpd,
          rv.skillRating,
          sideOffset,
        );
        this.aiRacers.push(racer);

        const custom = createDefaultCustomization(vSpec);
        custom.paintColor = rv.color;
        custom.paintAccent = rv.accent;
        custom.neonColor = rv.color;
        const rig = buildVehicleMesh(vSpec, custom);
        fx.applyRigLighting(rig, weather);
        rig.root.position.set(rx, 0, rz);
        rig.root.rotation.y = event.startHeading;
        this.scene.add(rig.root);
        this.aiRigs.set(racer.id, rig);
      }
    }

    this.updateCheckpointGate();
  }

  public abort(eventMarkers: Map<string, THREE.Group>, ghost: GhostSystem): void {
    this.activeEvent = null;
    this.dragState = null;
    this.extractionState = null;
    this.checkpointGate.visible = false;
    this.nextCheckpointGate.visible = false;
    this.racingLineMesh.visible = false;
    this.cornerChevronGroup.visible = false;
    this.lockupBeacon.visible = false;
    this.extractBeacon.visible = false;
    for (const marker of eventMarkers.values()) marker.visible = true;
    this.clearAiRacers();
    ghost.clear();
  }

  public clearAiRacers(): void {
    for (const rig of this.aiRigs.values()) {
      this.scene.remove(rig.root);
      rig.dispose();
    }
    this.aiRigs.clear();
    this.aiRacers = [];
  }

  public step(opts: {
    simDt: number;
    throttle: number;
    physics: VehiclePhysicsState;
    redlineRpm: number;
    idleRpm: number;
    difficulty: DifficultyLevel;
    rubberBanding: boolean;
    colliderGrid: SpatialHashGrid<ColliderAABB>;
    pursuit: PursuitDirector;
    traffic: TrafficSystem;
    ghost: GhostSystem;
    audio: AudioDirector;
    cam: CameraSystem;
    onFinish: (extra: {
      position: number;
      finishTimeSec: number;
      driftScore?: number;
      reactionTimeMs?: number | null;
      busted?: boolean;
      extractionSuccess?: boolean;
      didMeetTarget?: boolean;
    }) => void;
  }): void {
    const {
      simDt,
      throttle,
      physics,
      redlineRpm,
      idleRpm,
      difficulty,
      rubberBanding,
      colliderGrid,
      pursuit,
      traffic,
      ghost,
      audio,
      cam,
      onFinish,
    } = opts;

    if (physics.speedKmh > this.racePeakSpeed) this.racePeakSpeed = physics.speedKmh;
    const ev = this.activeEvent;
    if (!ev) return;

    // Countdown & timer
    if (ev.type !== 'drag') {
      if (this.eventCountdown > 0) {
        this.eventCountdown = Math.max(0, this.eventCountdown - simDt);
        const ceil = Math.ceil(this.eventCountdown);
        if (ceil < this.lastBeepSec && ceil >= 0) {
          this.lastBeepSec = ceil;
          audio.playCountdownBeep(ceil === 0);
        }
      } else {
        this.raceTimer += simDt;
      }
    }

    if (this.eventCountdown <= 0) {
      ghost.step(simDt, this.raceTimer, physics);
    }

    // Drag race progression
    if (ev.type === 'drag' && this.dragState) {
      const distM = Math.hypot(physics.x - this.dragStartX, physics.z - this.dragStartZ);
      const rpmNorm = (physics.rpm - idleRpm) / Math.max(1, redlineRpm - idleRpm);
      const prevPhase = this.dragState.phase;
      this.dragState = stepDragRace(this.dragState, simDt, throttle, rpmNorm, distM, this.dragOpponentTime, 402.3);
      if (prevPhase !== this.dragState.phase && this.dragState.phase === 'launched') {
        audio.playCountdownBeep(true);
      }
      if (this.aiRacers[0]) {
        const opp = this.aiRacers[0];
        const fwdX = -Math.sin(ev.startHeading);
        const fwdZ = -Math.cos(ev.startHeading);
        const rightX = Math.cos(ev.startHeading);
        const rightZ = -Math.sin(ev.startHeading);
        opp.x = this.dragStartX + rightX * 5.6 + fwdX * (this.dragState.opponentProgress * 402.3);
        opp.z = this.dragStartZ + rightZ * 5.6 + fwdZ * (this.dragState.opponentProgress * 402.3);
        opp.speedKmh = this.dragState.phase === 'launched' ? 210 + this.dragState.opponentProgress * 120 : 0;
        opp.wheelSpin += (opp.speedKmh / 3.6) * simDt * 2.5;
      }
      if (this.dragState.phase === 'finished') {
        const won = (this.dragState.finishTime ?? 99) <= this.dragOpponentTime;
        onFinish({
          position: won ? 1 : 2,
          finishTimeSec: this.dragState.finishTime ?? 12,
          reactionTimeMs: this.dragState.reactionTimeMs,
        });
        return;
      }
    }

    // Extraction mode progression
    if (ev.type === 'extraction' && this.extractionState?.active) {
      this.extractionState.timeRemaining = Math.max(0, this.extractionState.timeRemaining - simDt);
      const distLock = Math.hypot(
        physics.x - this.extractionState.lockupPos.x,
        physics.z - this.extractionState.lockupPos.z,
      );
      const distExt = Math.hypot(
        physics.x - this.extractionState.extractionPos.x,
        physics.z - this.extractionState.extractionPos.z,
      );
      if (!this.extractionState.recovered && distLock < 18) {
        this.extractionState.recovered = true;
        this.extractionState.phase = 'extract';
        this.lockupBeacon.visible = false;
        this.extractBeacon.visible = true;
        audio.playCountdownBeep(true);
        pursuit.addHeat(95);
      } else if (this.extractionState.recovered && distExt < 22) {
        this.extractionState.phase = 'escaped';
        this.extractionState.active = false;
        onFinish({ position: 1, finishTimeSec: this.raceTimer, extractionSuccess: true });
        return;
      } else if (this.extractionState.timeRemaining <= 0) {
        this.extractionState.phase = 'failed';
        this.extractionState.active = false;
        onFinish({ position: 2, finishTimeSec: this.raceTimer, extractionSuccess: false });
        return;
      }
      this.extractionState.rivalDistanceM = Math.round(this.extractionState.recovered ? distExt : distLock);
    }

    // Standard checkpoint progression
    if (ev.type !== 'drag' && ev.type !== 'extraction' && this.eventCountdown <= 0) {
      const cps = ev.checkpoints;
      const cp = cps[this.playerCheckpoint % cps.length];
      if (Math.hypot(physics.x - cp.x, physics.z - cp.z) < 24) {
        this.playerCheckpoint += 1;
        audio.playCountdownBeep(false);
        if (this.playerCheckpoint >= cps.length) {
          const isLapRace = ev.type === 'circuit' || ev.type === 'rival';
          if (isLapRace && this.playerLap < ev.laps) {
            this.playerLap += 1;
            this.playerCheckpoint = 0;
          } else {
            const finalDrift = bankPendingDriftScore(physics);
            const finishedAhead = this.aiRacers.filter((r) => r.finished).length;
            const wonByTarget =
              ev.type === 'time-trial' || ev.type === 'stunt'
                ? this.raceTimer <= (ev.targetTime ?? 999)
                : ev.type === 'highway-speed'
                  ? this.racePeakSpeed >= (ev.targetSpeedKmh ?? 240)
                  : undefined;
            onFinish({
              position: finishedAhead + 1,
              finishTimeSec: this.raceTimer,
              driftScore: finalDrift,
              didMeetTarget: wonByTarget,
            });
            return;
          }
        }
        this.updateCheckpointGate();
      }
    }

    // AI racers with normalized segment progress rubber-banding & awareness
    if (ev.type !== 'drag' && this.eventCountdown <= 0) {
      const cpLen = Math.max(1, ev.checkpoints.length);
      const pIdx = this.playerCheckpoint % cpLen;
      const cpNow = ev.checkpoints[pIdx];
      const cpPrev =
        this.playerCheckpoint === 0 && this.playerLap === 1
          ? ev.startPos
          : ev.checkpoints[(pIdx - 1 + cpLen) % cpLen];
      const segDx = cpNow ? cpNow.x - cpPrev.x : 0;
      const segDz = cpNow ? cpNow.z - cpPrev.z : 0;
      const segLenSq = segDx * segDx + segDz * segDz;
      const pT =
        segLenSq > 1
          ? Math.max(0, Math.min(1, ((physics.x - cpPrev.x) * segDx + (physics.z - cpPrev.z) * segDz) / segLenSq))
          : 0;
      const playerProgress = (this.playerLap - 1) * cpLen + this.playerCheckpoint + pT;
      const isLapRace = ev.type === 'circuit' || ev.type === 'rival';

      const sharedHazards: { x: number; z: number }[] = [];
      for (const u of pursuit.state.units) sharedHazards.push({ x: u.x, z: u.z });
      for (const tc of traffic.cars) {
        if (Math.hypot(tc.x - physics.x, tc.z - physics.z) < 160) {
          sharedHazards.push({ x: tc.x, z: tc.z });
        }
      }

      for (const r of this.aiRacers) {
        const localColliders = colliderGrid.query(r.x, r.z, 26);
        stepAiRacer(
          r,
          ev.checkpoints,
          ev.laps,
          isLapRace,
          simDt,
          this.raceTimer,
          playerProgress,
          difficulty,
          this.aiRacers,
          ev.startPos,
          rubberBanding,
          {
            playerPos: { x: physics.x, z: physics.z },
            hazards: sharedHazards,
            colliders: localColliders,
          },
        );
        const dx = physics.x - r.x;
        const dz = physics.z - r.z;
        const dist = Math.hypot(dx, dz);
        if (dist > 0.01 && dist < 3.4) {
          const nx = dx / dist;
          const nz = dz / dist;
          const push = (3.4 - dist) * 0.55;
          physics.x += nx * push;
          physics.z += nz * push;
          r.x -= nx * push * 0.7;
          r.z -= nz * push * 0.7;
          cam.addTrauma(0.16);
          audio.playCollision(8);
        }
      }
    }
  }

  public finish(opts: {
    save: SaveDataV1;
    vehicleId: string;
    physics: VehiclePhysicsState;
    heatLevel: number;
    eventMarkers: Map<string, THREE.Group>;
    ghost: GhostSystem;
    audio: AudioDirector;
    extra: {
      position: number;
      finishTimeSec: number;
      driftScore?: number;
      reactionTimeMs?: number | null;
      busted?: boolean;
      extractionSuccess?: boolean;
      didMeetTarget?: boolean;
    };
  }): { event: RaceEventDef; result: RaceResultSnapshot } | null {
    if (!this.activeEvent) return null;
    const ev = this.activeEvent;
    const { save, vehicleId, physics, heatLevel, eventMarkers, ghost, audio, extra } = opts;

    ghost.maybePersist(ev, vehicleId, extra.finishTimeSec, extra.driftScore ?? physics.driftTotalScore, extra.busted);
    const result = evaluateRaceResult(save, {
      event: ev,
      position: extra.position,
      totalRacers: this.aiRacers.length + 1,
      finishTimeSec: extra.finishTimeSec,
      driftScore: extra.driftScore ?? physics.driftTotalScore,
      reactionTimeMs: extra.reactionTimeMs,
      topSpeedKmh: this.racePeakSpeed,
      heatLevelAtFinish: heatLevel,
      busted: extra.busted,
      extractionSuccess: extra.extractionSuccess,
      didMeetTarget: extra.didMeetTarget,
    });
    audio.playResultCue(result.won);
    this.abort(eventMarkers, ghost);
    return { event: ev, result };
  }

  public syncAiVisuals(): void {
    for (const r of this.aiRacers) {
      const rig = this.aiRigs.get(r.id);
      if (!rig) continue;
      rig.root.position.set(r.x, 0, r.z);
      rig.root.rotation.y = r.heading + (r.driftVisualYaw ?? 0);
      for (const w of rig.wheels) w.rotation.x = -r.wheelSpin;
    }
  }

  public appendMinimapBlips(blips: MinimapBlip[]): void {
    for (const r of this.aiRacers) {
      blips.push({ x: r.x, z: r.z, type: 'rival', color: '#f59e0b' });
    }
    if (this.activeEvent && this.activeEvent.checkpoints.length > 0 && !this.extractionState) {
      const cp = this.activeEvent.checkpoints[this.playerCheckpoint % this.activeEvent.checkpoints.length];
      blips.push({ x: cp.x, z: cp.z, type: 'checkpoint', color: '#22d3ee', active: true });
    }
    if (this.extractionState?.active) {
      blips.push({
        x: this.extractionState.recovered ? this.extractionState.extractionPos.x : this.extractionState.lockupPos.x,
        z: this.extractionState.recovered ? this.extractionState.extractionPos.z : this.extractionState.lockupPos.z,
        type: this.extractionState.recovered ? 'extraction' : 'lockup',
        color: this.extractionState.recovered ? '#10b981' : '#f43f5e',
        active: true,
      });
    }
  }

  public getRaceStanding(physics: VehiclePhysicsState): { position: number; nextDist: number } {
    let nextDist = 0;
    let position = 1;
    if (this.activeEvent && this.activeEvent.checkpoints.length > 0) {
      const cpLen = this.activeEvent.checkpoints.length;
      const cp = this.activeEvent.checkpoints[this.playerCheckpoint % cpLen];
      nextDist = Math.hypot(physics.x - cp.x, physics.z - cp.z);
      const myScore = (this.playerLap - 1) * cpLen + this.playerCheckpoint - nextDist * 0.002;
      for (const r of this.aiRacers) {
        const rcp = this.activeEvent.checkpoints[r.checkpointIndex % cpLen];
        const rDist = Math.hypot(r.x - rcp.x, r.z - rcp.z);
        const rScore = (r.lap - 1) * cpLen + r.checkpointIndex - rDist * 0.002;
        if (r.finished || rScore > myScore) position += 1;
      }
    }
    return { position, nextDist };
  }

  public updateCheckpointGate(): void {
    if (!this.activeEvent || this.activeEvent.type === 'extraction' || this.activeEvent.type === 'drag') {
      this.checkpointGate.visible = false;
      this.nextCheckpointGate.visible = false;
      this.racingLineMesh.visible = false;
      this.cornerChevronGroup.visible = false;
      return;
    }
    const cps = this.activeEvent.checkpoints;
    if (cps.length === 0) return;
    const cpIdx = this.playerCheckpoint % cps.length;
    const cp = cps[cpIdx];
    const prevCp =
      this.playerCheckpoint === 0 && this.playerLap === 1
        ? this.activeEvent.startPos
        : cps[(cpIdx - 1 + cps.length) % cps.length];
    const hasNext = this.activeEvent.type === 'circuit' || this.activeEvent.type === 'rival' || cpIdx + 1 < cps.length;
    const nextCp = hasNext ? cps[(cpIdx + 1) % cps.length] : null;

    this.checkpointGate.position.set(cp.x, 0, cp.z);
    if (nextCp && (nextCp.x !== cp.x || nextCp.z !== cp.z)) {
      this.checkpointGate.rotation.y = Math.atan2(-(nextCp.x - cp.x), -(nextCp.z - cp.z));
    } else {
      this.checkpointGate.rotation.y = Math.atan2(-(cp.x - prevCp.x), -(cp.z - prevCp.z));
    }
    this.checkpointGate.visible = true;

    if (nextCp) {
      this.nextCheckpointGate.position.set(nextCp.x, 0, nextCp.z);
      const afterCp = cps[(cpIdx + 2) % cps.length];
      if (afterCp && (afterCp.x !== nextCp.x || afterCp.z !== nextCp.z)) {
        this.nextCheckpointGate.rotation.y = Math.atan2(-(afterCp.x - nextCp.x), -(afterCp.z - nextCp.z));
      }
      this.nextCheckpointGate.visible = true;
    } else {
      this.nextCheckpointGate.visible = false;
    }

    const segDx = cp.x - prevCp.x;
    const segDz = cp.z - prevCp.z;
    const segLen = Math.max(1, Math.hypot(segDx, segDz));
    const dirX = segDx / segLen;
    const dirZ = segDz / segLen;
    const segHeading = Math.atan2(-dirX, -dirZ);
    const count = Math.min(28, Math.max(1, Math.floor(segLen / 18)));
    let instIdx = 0;

    for (let i = 1; i <= count && instIdx < 60; i++) {
      const frac = i / (count + 1);
      if (this.playerCheckpoint === 0 && this.playerLap === 1 && segLen * frac < 20) continue;
      _dummy.position.set(prevCp.x + segDx * frac, 0.065, prevCp.z + segDz * frac);
      _dummy.rotation.set(0, segHeading, 0);
      _dummy.scale.set(1, 1, 1);
      _dummy.updateMatrix();
      this.racingLineMesh.setMatrixAt(instIdx, _dummy.matrix);
      const distLeft = segLen * (1 - frac);
      _color.setHex(nextCp && distLeft < 34 ? 0xf43f5e : nextCp && distLeft < 72 ? 0xf59e0b : 0x22d3ee);
      this.racingLineMesh.setColorAt(instIdx, _color);
      instIdx += 1;
    }

    if (nextCp && instIdx < 60) {
      const nDx = nextCp.x - cp.x;
      const nDz = nextCp.z - cp.z;
      const nLen = Math.max(1, Math.hypot(nDx, nDz));
      const nDirX = nDx / nLen;
      const nDirZ = nDz / nLen;
      const nHeading = Math.atan2(-nDirX, -nDirZ);
      for (let j = 1; j <= 5 && instIdx < 60; j++) {
        _dummy.position.set(cp.x + nDirX * j * 18, 0.065, cp.z + nDirZ * j * 18);
        _dummy.rotation.set(0, nHeading, 0);
        _dummy.scale.set(0.92, 0.92, 0.92);
        _dummy.updateMatrix();
        this.racingLineMesh.setMatrixAt(instIdx, _dummy.matrix);
        _color.setHex(0xe879f9);
        this.racingLineMesh.setColorAt(instIdx, _color);
        instIdx += 1;
      }
      if (dirX * nDirX + dirZ * nDirZ < 0.65) {
        this.cornerChevronGroup.position.set(cp.x + dirX * 15, 0, cp.z + dirZ * 15);
        this.cornerChevronGroup.rotation.y = Math.atan2(dirX, dirZ);
        this.cornerChevronGroup.visible = true;
      } else {
        this.cornerChevronGroup.visible = false;
      }
    } else {
      this.cornerChevronGroup.visible = false;
    }

    _dummy.position.set(0, -999, 0);
    _dummy.scale.set(0.01, 0.01, 0.01);
    _dummy.updateMatrix();
    for (let k = instIdx; k < 60; k++) {
      this.racingLineMesh.setMatrixAt(k, _dummy.matrix);
    }
    this.racingLineMesh.instanceMatrix.needsUpdate = true;
    if (this.racingLineMesh.instanceColor) this.racingLineMesh.instanceColor.needsUpdate = true;
    this.racingLineMesh.visible = true;
  }

  public dispose(): void {
    this.clearAiRacers();
    this.scene.remove(this.gatesGroup);
    disposeObjectTree(this.gatesGroup);
  }
}
