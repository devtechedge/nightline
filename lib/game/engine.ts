import * as THREE from 'three';
import {
  CameraMode,
  DragState,
  ExtractionState,
  GhostFrame,
  HudDensity,
  HudSnapshot,
  MinimapBlip,
  PhotoLut,
  PhotoModeState,
  PoliceSystemState,
  PursuitBreakerState,
  RaceEventDef,
  RaceResultSnapshot,
  ReplayFrame,
  ReplayHudState,
  SaveDataV1,
  VehicleCustomization,
  VehiclePhysicsState,
  VehicleSpec,
  WeatherMode,
} from '@/lib/game/types';
import {
  bankPendingDriftScore,
  ColliderAABB,
  computeDraftFactor,
  createInitialDragState,
  createInitialPhysicsState,
  stepDragRace,
  stepVehiclePhysics,
} from '@/lib/game/physics';
import {
  addHeat,
  createInitialPoliceSystem,
  stepPoliceSystem,
  triggerPursuitBreaker,
} from '@/lib/game/police';
import { AiRacerState, createAiRacer, stepAiRacer } from '@/lib/game/ai';
import { buildVesperCity, CityBuildResult } from '@/lib/game/cityBuilder';
import { buildVehicleMesh, clearVehicleTextureCaches, VehicleRig } from '@/lib/game/vehicleMesh';
import { createGarageFloorTexture } from '@/lib/game/textures';
import { InputManager, VirtualTouchInput } from '@/lib/game/input';
import { AudioEngine } from '@/lib/game/audio';
import { getVehicleSpec } from '@/lib/data/vehicles';
import { computeVehicleStats, createDefaultCustomization } from '@/lib/data/upgrades';
import {
  DESTRUCTIBLE_BILLBOARDS,
  DRIFT_ZONES,
  getDistrictAt,
  PURSUIT_BREAKERS,
  REPAIR_STATIONS,
  ROAD_GRID_LINES,
  SPEED_TRAPS,
  STUNT_RAMPS,
} from '@/lib/data/districts';
import { RACE_EVENTS, RIVAL_MAP } from '@/lib/data/events';
import { evaluateRaceResult } from '@/lib/game/progression';
import { SpatialHashGrid } from '@/lib/game/spatialHash';
import { loadGhostRun, saveGhostRun } from '@/lib/game/idb';
import { RendererSystem } from '@/lib/game/systems/RendererSystem';
import { EnvironmentSystem } from '@/lib/game/systems/EnvironmentSystem';
import { CameraSystem } from '@/lib/game/systems/CameraSystem';
import { ParticleSystem } from '@/lib/game/systems/ParticleSystem';
import { DecalSystem } from '@/lib/game/systems/DecalSystem';
import { TrafficSystem } from '@/lib/game/systems/TrafficSystem';

const CAMERA_MODES: CameraMode[] = ['chase', 'close-chase', 'hood', 'cockpit', 'bumper', 'replay'];
const MAX_REPLAY_FRAMES = 1800; // ~30s @ 60Hz sampling
const FIXED_PHYSICS_DT = 1 / 120; // deterministic 120Hz internal physics substep

const _dummy = new THREE.Object3D();
const _color = new THREE.Color();

export interface EngineCallbacks {
  onHudUpdate: (snapshot: HudSnapshot) => void;
  onRaceFinished: (event: RaceEventDef, result: RaceResultSnapshot) => void;
  onPauseRequest: () => void;
  onNearbyEventInteract: (eventId: string) => void;
  onPursuitEscaped: (bonusCash: number) => void;
  onFreeRoamBusted: (penalty: number) => void;
  onDistanceTick: (deltaKm: number, topSpeed: number) => void;
  onMuteToggle: () => void;
  onWebglError: (message: string) => void;
  onWorldActivityBonus?: (cash: number, label: string) => void;
  onRadioEvent?: (reason: string, context: string) => void;
  onPhotoCapture?: (dataUrl: string) => void;
}

type EngineMode = 'title' | 'driving' | 'garage' | 'paused';

export class NightlineEngine {
  private container: HTMLElement;
  private callbacks: EngineCallbacks;

  private rendererSys!: RendererSystem;
  private envSys!: EnvironmentSystem;
  private camSys!: CameraSystem;
  private particleSys!: ParticleSystem;
  private decalSys!: DecalSystem;
  private trafficSys!: TrafficSystem;

  private scene!: THREE.Scene;
  private city!: CityBuildResult;
  private colliderGrid = new SpatialHashGrid<ColliderAABB>(48);

  private garageGroup!: THREE.Group;
  private garageCarAnchor!: THREE.Group;
  private garageFloorTex: THREE.CanvasTexture | null = null;

  private playerRig!: VehicleRig;
  private garageRig: VehicleRig | null = null;
  private ghostRig: VehicleRig | null = null;

  private policeRigs = new Map<string, VehicleRig>();
  private aiRigs = new Map<string, VehicleRig>();
  private aiRacers: AiRacerState[] = [];

  private checkpointGate!: THREE.Group;
  private nextCheckpointGate!: THREE.Group;
  private racingLineMesh!: THREE.InstancedMesh;
  private cornerChevronGroup!: THREE.Group;
  private lockupBeacon!: THREE.Group;
  private extractBeacon!: THREE.Group;

  // Dynamic world props & tactical police visuals
  private chopperGroup!: THREE.Group;
  private chopperRotor!: THREE.Mesh;
  private spikeMeshes = new Map<string, THREE.Group>();
  private breakerStates: PursuitBreakerState[] = [];
  private breakerMeshes = new Map<string, THREE.Group>();
  private billboardStates = new Map<string, { destroyed: boolean; mesh: THREE.Group; respawn: number }>();
  private overheadJet!: THREE.Group;

  public input: InputManager;
  private audio = new AudioEngine();

  private frameId = 0;
  private isTimeoutFrame = false;
  private lastTimeMs = 0;
  private accumulator = 0;
  private elapsedSec = 0;
  private hudTimer = 0;
  private distSaveTimer = 0;
  private lastSavedDistM = 0;
  private hitStopTimer = 0;
  private thunderTimer = 14;
  private disposed = false;

  // Frame interpolation state (120Hz physics -> smooth render)
  private prevX = 0;
  private prevY = 0;
  private prevZ = -78;
  private prevHeading = 0;

  // FPS tracking
  private fpsAccum = 0;
  private fpsFrames = 0;
  private currentFps = 60;

  // Runtime state
  private mode: EngineMode = 'title';
  private save!: SaveDataV1;
  private activeSpec!: VehicleSpec;
  private activeCustom!: VehicleCustomization;
  private physics!: VehiclePhysicsState;
  private police: PoliceSystemState = createInitialPoliceSystem();

  // Drag / Garage pointer state
  private isDraggingGarage = false;
  private isDraggingPhoto = false;
  private lastPointerX = 0;
  private lastPointerY = 0;

  // Active Event state
  private activeEvent: RaceEventDef | null = null;
  private eventCountdown = 0;
  private lastBeepSec = 4;
  private raceTimer = 0;
  private playerCheckpoint = 0;
  private playerLap = 1;
  private racePeakSpeed = 0;
  private dragState: DragState | null = null;
  private dragStartZ = 0;
  private dragStartX = 0;
  private dragOpponentTime = 11.8;
  private extractionState: ExtractionState | null = null;

  // Replay & Ghost buffers
  private replayFrames: ReplayFrame[] = [];
  private replaySampleAccum = 0;
  private replayActive = false;
  private replayPlaying = false;
  private replaySpeed: 0.25 | 0.5 | 1 | 2 = 1;
  private replayCursor = 0;
  private replayCameraPreset: CameraMode = 'replay';

  private ghostRecording: GhostFrame[] = [];
  private ghostSampleAccum = 0;
  private ghostPlayback: GhostFrame[] = [];
  private ghostBestTime = Infinity;
  private ghostDeltaMs: number | null = null;

  // Photo Mode state
  private photoState: PhotoModeState = {
    active: false,
    fov: 48,
    dofBlur: 0,
    lut: 'none',
    hideHud: false,
  };

  // Free-roam activities & juice
  private trapCooldowns = new Map<string, number>();
  private rampCooldowns = new Map<string, number>();
  private repairCooldown = 0;
  private repairFlashTimer = 0;
  private driftZoneScore = 0;
  private driftZoneId: string | null = null;
  private nearMissCount = 0;
  private activityCallout: string | null = null;
  private activityCalloutTimer = 0;
  private radioBanner: string | null = null;
  private radioBannerTimer = 0;
  private outrunTargetName: string | null = null;
  private hudDensity: HudDensity = 'standard';
  private headlightFlashTimer = 0;
  private spikeWarning = false;
  private lastThrottle = 0;
  private backfireCooldown = 0;
  private lastRadioPingSec = 0;

  constructor(container: HTMLElement, initialSave: SaveDataV1, callbacks: EngineCallbacks) {
    this.container = container;
    this.save = initialSave;
    this.hudDensity = initialSave.settings.hudDensity ?? 'standard';
    this.callbacks = callbacks;
    this.input = new InputManager(initialSave.settings.keyBindings);
    this.audio.updateSettings(initialSave.settings);

    const owned = initialSave.ownedVehicles[initialSave.selectedVehicleId];
    this.activeSpec = getVehicleSpec(initialSave.selectedVehicleId);
    this.activeCustom = owned ? owned.customization : createDefaultCustomization(this.activeSpec);
    this.physics = createInitialPhysicsState(0, -78, 0, this.activeSpec);
    this.prevX = this.physics.x;
    this.prevY = this.physics.y;
    this.prevZ = this.physics.z;
    this.prevHeading = this.physics.heading;

    this.initScene();
  }

  private initScene(): void {
    try {
      this.rendererSys = new RendererSystem({
        container: this.container,
        quality: this.save.settings.quality,
        onWebglError: this.callbacks.onWebglError,
      });
    } catch {
      this.callbacks.onWebglError('WebGL2 is unavailable on this browser. Please enable hardware acceleration.');
      return;
    }

    const width = Math.max(1, this.container.clientWidth || window.innerWidth);
    const height = Math.max(1, this.container.clientHeight || window.innerHeight);

    this.scene = new THREE.Scene();
    const camera = new THREE.PerspectiveCamera(60, width / height, 0.25, 2200);
    this.camSys = new CameraSystem(camera);
    this.rendererSys.initComposer(this.scene, camera);

    this.envSys = new EnvironmentSystem(
      this.scene,
      this.rendererSys.renderer,
      this.save.settings.weather,
      this.rendererSys.renderer.shadowMap.enabled,
    );

    // Build Vesper City + insert all static colliders into chunked SpatialHashGrid
    const maxAniso = this.rendererSys.renderer.capabilities.getMaxAnisotropy();
    this.city = buildVesperCity(maxAniso);
    this.scene.add(this.city.group);
    this.colliderGrid.clear();
    this.colliderGrid.insertMany(this.city.colliders);
    this.city.applyTimeOfDay(this.save.settings.weather);

    this.rebuildPlayerRig();
    this.buildGarageShowroom();
    this.buildEventGates();
    this.buildWorldActivities();
    this.buildChopperMesh();
    this.buildOverheadJet();

    this.trafficSys = new TrafficSystem(this.scene, 26);
    this.trafficSys.applyWeather(this.save.settings.weather);

    this.particleSys = new ParticleSystem(this.scene, 340, 380);
    this.decalSys = new DecalSystem(this.scene, 420);

    if (!this.rendererSys.isSoftwareGl) {
      this.rendererSys.renderer.compile(this.scene, this.camSys.camera);
    }

    this.input.attach();
    window.addEventListener('resize', this.onResize);
    this.rendererSys.renderer.domElement.addEventListener('pointerdown', this.onPointerDown);
    window.addEventListener('pointermove', this.onPointerMove);
    window.addEventListener('pointerup', this.onPointerUp);
    this.rendererSys.renderer.domElement.addEventListener('wheel', this.onWheel, { passive: true });

    this.lastTimeMs = performance.now();
    this.tick();
  }

  private buildGarageShowroom(): void {
    this.garageGroup = new THREE.Group();
    this.garageGroup.position.set(0, 260, 0);
    this.garageGroup.visible = false;

    this.garageFloorTex = createGarageFloorTexture();
    const floor = new THREE.Mesh(
      new THREE.PlaneGeometry(54, 54),
      new THREE.MeshStandardMaterial({
        color: 0x8d99ae,
        map: this.garageFloorTex,
        roughness: 0.32,
        metalness: 0.24,
        envMapIntensity: 0.55,
      }),
    );
    floor.rotation.x = -Math.PI / 2;
    this.garageGroup.add(floor);

    const plinth = new THREE.Mesh(
      new THREE.CylinderGeometry(4.15, 4.5, 0.28, 48),
      new THREE.MeshStandardMaterial({ color: 0x1e2633, roughness: 0.28, metalness: 0.62, envMapIntensity: 0.65 }),
    );
    plinth.position.y = 0.14;
    this.garageGroup.add(plinth);

    const ring = new THREE.Mesh(
      new THREE.TorusGeometry(4.28, 0.042, 8, 64),
      new THREE.MeshBasicMaterial({ color: 0x38bdf8 }),
    );
    ring.rotation.x = Math.PI / 2;
    ring.position.y = 0.26;
    this.garageGroup.add(ring);

    const frameMat = new THREE.MeshStandardMaterial({ color: 0x293241, roughness: 0.45, metalness: 0.85 });
    const softboxMat = new THREE.MeshBasicMaterial({ color: 0xf8fafc });
    for (const bx of [-2.8, 0, 2.8]) {
      const panel = new THREE.Mesh(new THREE.BoxGeometry(1.05, 0.1, 7.6), softboxMat);
      panel.position.set(bx, 5.2, 0);
      this.garageGroup.add(panel);
      const housing = new THREE.Mesh(new THREE.BoxGeometry(1.24, 0.2, 7.9), frameMat);
      housing.position.set(bx, 5.36, 0);
      this.garageGroup.add(housing);
    }
    for (const bz of [-3.4, 3.4]) {
      const truss = new THREE.Mesh(new THREE.BoxGeometry(9.6, 0.24, 0.28), frameMat);
      truss.position.set(0, 5.45, bz);
      this.garageGroup.add(truss);
    }

    const wall = new THREE.Mesh(
      new THREE.CylinderGeometry(16, 16, 10, 40, 1, true),
      new THREE.MeshStandardMaterial({ color: 0x334155, roughness: 0.72, metalness: 0.18, side: THREE.BackSide }),
    );
    wall.position.y = 5.0;
    this.garageGroup.add(wall);

    const ribGeo = new THREE.BoxGeometry(0.55, 9.6, 0.72);
    const ribMat = new THREE.MeshStandardMaterial({ color: 0x3b485e, roughness: 0.48, metalness: 0.6 });
    const accentGeo = new THREE.BoxGeometry(0.08, 4.8, 0.08);
    const accentCyan = new THREE.MeshBasicMaterial({ color: 0x38bdf8 });
    const accentAmber = new THREE.MeshBasicMaterial({ color: 0xf59e0b });
    for (let i = 0; i < 16; i++) {
      const a = (i / 16) * Math.PI * 2;
      const rib = new THREE.Mesh(ribGeo, ribMat);
      rib.position.set(Math.sin(a) * 15.1, 4.8, Math.cos(a) * 15.1);
      rib.rotation.y = a;
      this.garageGroup.add(rib);
      if (i % 2 === 0) {
        const strip = new THREE.Mesh(accentGeo, i % 4 === 0 ? accentCyan : accentAmber);
        strip.position.set(Math.sin(a) * 14.7, 2.8, Math.cos(a) * 14.7);
        strip.rotation.y = a;
        this.garageGroup.add(strip);
      }
    }

    const studioSpot = new THREE.PointLight(0xffffff, 7.5, 36);
    studioSpot.position.set(0, 4.9, 0.6);
    const studioRim = new THREE.PointLight(0xffcf87, 5.2, 34);
    studioRim.position.set(-7.5, 2.8, -6.5);
    const studioFill = new THREE.PointLight(0x93c5fd, 4.8, 34);
    studioFill.position.set(8.0, 2.8, 6.2);
    const studioBack = new THREE.PointLight(0xe2e8f0, 4.2, 32);
    studioBack.position.set(0, 2.8, -10.5);
    this.garageGroup.add(studioSpot, studioRim, studioFill, studioBack);

    this.garageCarAnchor = new THREE.Group();
    this.garageCarAnchor.position.y = 0.28;
    this.garageGroup.add(this.garageCarAnchor);
    this.scene.add(this.garageGroup);
  }

  private buildEventGates(): void {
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
    this.scene.add(this.checkpointGate);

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
    this.scene.add(this.nextCheckpointGate);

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
    this.scene.add(this.racingLineMesh);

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
    this.scene.add(this.cornerChevronGroup);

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
    this.scene.add(this.lockupBeacon);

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
    this.scene.add(this.extractBeacon);
  }

  private buildWorldActivities(): void {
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
      g.position.set(tr.x, 0, tr.z);
      g.rotation.y = tr.heading;
      this.scene.add(g);
    }

    // 2. Stunt Ramps (high-vis launch wedges)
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
      g.position.set(rp.x, 0, rp.z);
      g.rotation.y = rp.heading;
      this.scene.add(g);
    }

    // 3. Drive-through Gas / Repair Stations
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
      g.position.set(st.x, 0, st.z);
      g.rotation.y = st.heading;
      this.scene.add(g);
    }

    // 4. Destructible Pursuit Breakers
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
      g.position.set(pb.x, 0, pb.z);
      this.scene.add(g);
      this.breakerMeshes.set(pb.id, g);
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
      g.position.set(bb.x, 0, bb.z);
      g.rotation.y = bb.heading;
      this.scene.add(g);
      this.billboardStates.set(bb.id, { destroyed: false, mesh: g, respawn: 0 });
    }
  }

  private buildChopperMesh(): void {
    this.chopperGroup = new THREE.Group();
    const hull = new THREE.Mesh(
      new THREE.BoxGeometry(2.4, 1.5, 5.2),
      new THREE.MeshStandardMaterial({ color: 0x0f172a, roughness: 0.35, metalness: 0.75 }),
    );
    const tail = new THREE.Mesh(
      new THREE.BoxGeometry(0.55, 0.65, 5.5),
      new THREE.MeshStandardMaterial({ color: 0x1e293b, roughness: 0.4, metalness: 0.7 }),
    );
    tail.position.set(0, 0.2, 4.8);
    this.chopperRotor = new THREE.Mesh(
      new THREE.BoxGeometry(9.5, 0.12, 0.42),
      new THREE.MeshBasicMaterial({ color: 0x94a3b8 }),
    );
    this.chopperRotor.position.set(0, 1.15, 0);
    const spotlightCone = new THREE.Mesh(
      new THREE.ConeGeometry(12, 44, 16, 1, true),
      new THREE.MeshBasicMaterial({
        color: 0xe0f2fe,
        transparent: true,
        opacity: 0.18,
        side: THREE.DoubleSide,
        depthWrite: false,
      }),
    );
    spotlightCone.position.set(0, -22, -2);
    this.chopperGroup.add(hull, tail, this.chopperRotor, spotlightCone);
    this.chopperGroup.visible = false;
    this.scene.add(this.chopperGroup);
  }

  private buildOverheadJet(): void {
    this.overheadJet = new THREE.Group();
    const jetMat = new THREE.MeshBasicMaterial({ color: 0xe2e8f0 });
    const fuse = new THREE.Mesh(new THREE.BoxGeometry(1.8, 1.2, 16), jetMat);
    const wing = new THREE.Mesh(new THREE.BoxGeometry(18, 0.28, 3.2), jetMat);
    const tailWing = new THREE.Mesh(new THREE.BoxGeometry(6.4, 0.22, 1.5), jetMat);
    tailWing.position.z = 6.8;
    const beacon = new THREE.Mesh(new THREE.SphereGeometry(0.38, 6, 6), new THREE.MeshBasicMaterial({ color: 0xf43f5e }));
    beacon.position.set(-9, 0.2, 0);
    this.overheadJet.add(fuse, wing, tailWing, beacon);
    this.overheadJet.position.set(-200, 138, 460);
    this.overheadJet.rotation.y = -Math.PI / 2;
    this.scene.add(this.overheadJet);
  }

  private applyRigLighting(rig: VehicleRig, weather: WeatherMode): void {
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

  public applyWeatherMood(weather: WeatherMode): void {
    this.envSys?.setWeather(weather, true);
    this.city?.applyTimeOfDay(weather);
    this.trafficSys?.applyWeather(weather);
    if (this.playerRig) this.applyRigLighting(this.playerRig, weather);
    for (const rig of this.aiRigs.values()) this.applyRigLighting(rig, weather);
    for (const rig of this.policeRigs.values()) this.applyRigLighting(rig, weather);
  }

  public syncSave(save: SaveDataV1, rebuildCar = false): void {
    const prevWeather = this.save?.settings.weather;
    const prevQuality = this.save?.settings.quality;
    this.save = save;
    this.hudDensity = save.settings.hudDensity ?? this.hudDensity;
    this.audio.updateSettings(save.settings);
    this.input.setBindings(save.settings.keyBindings);
    if (prevQuality && prevQuality !== save.settings.quality) {
      this.rendererSys.setQuality(save.settings.quality);
    }
    if (prevWeather !== save.settings.weather) {
      this.envSys.setWeather(save.settings.weather, false);
      this.city?.applyTimeOfDay(save.settings.weather);
      this.trafficSys?.applyWeather(save.settings.weather);
      if (this.playerRig) this.applyRigLighting(this.playerRig, save.settings.weather);
      for (const rig of this.aiRigs.values()) this.applyRigLighting(rig, save.settings.weather);
      for (const rig of this.policeRigs.values()) this.applyRigLighting(rig, save.settings.weather);
    }
    const owned = save.ownedVehicles[save.selectedVehicleId];
    const nextSpec = getVehicleSpec(save.selectedVehicleId);
    const nextCustom = owned ? owned.customization : createDefaultCustomization(nextSpec);
    if (rebuildCar || nextSpec.id !== this.activeSpec.id) {
      this.activeSpec = nextSpec;
      this.activeCustom = nextCustom;
      this.rebuildPlayerRig();
    } else {
      this.activeCustom = nextCustom;
    }
    if (this.mode === 'garage') {
      this.rebuildGarageRig();
    }
  }

  public previewGarageVehicle(vehicleId: string, custom: VehicleCustomization): void {
    this.rebuildGarageRig(getVehicleSpec(vehicleId), custom);
  }

  private rebuildPlayerRig(): void {
    if (this.playerRig) {
      this.scene.remove(this.playerRig.root);
      this.playerRig.dispose();
    }
    this.playerRig = buildVehicleMesh(this.activeSpec, this.activeCustom);
    this.applyRigLighting(this.playerRig, this.save.settings.weather);
    this.playerRig.root.position.set(this.physics.x, this.physics.y, this.physics.z);
    this.playerRig.root.rotation.y = this.physics.heading;
    this.scene.add(this.playerRig.root);
  }

  private rebuildGarageRig(spec?: VehicleSpec, custom?: VehicleCustomization): void {
    if (this.garageRig) {
      this.garageCarAnchor.remove(this.garageRig.root);
      this.garageRig.dispose();
    }
    this.garageRig = buildVehicleMesh(spec ?? this.activeSpec, custom ?? this.activeCustom, { hideBeams: true });
    for (const hm of this.garageRig.headlightMats) hm.emissiveIntensity = 0.95;
    this.garageCarAnchor.add(this.garageRig.root);
  }

  public setMode(mode: EngineMode): void {
    const prevMode = this.mode;
    this.mode = mode;
    if (mode === 'garage') {
      this.city.group.visible = false;
      this.playerRig.root.visible = false;
      this.garageGroup.visible = true;
      this.envSys.setGarageMode(true, this.rendererSys.bloomPass);
      this.rebuildGarageRig();
    } else {
      this.city.group.visible = true;
      this.playerRig.root.visible = true;
      this.garageGroup.visible = false;
      this.envSys.setGarageMode(false, this.rendererSys.bloomPass);
    }
    if (mode === 'driving') {
      this.audio.unlock();
      this.input.clear();
      if (prevMode === 'title') {
        this.physics.heading = 0;
        this.prevHeading = 0;
        this.playerRig.root.rotation.y = 0;
      }
      if (prevMode === 'title' || prevMode === 'garage') {
        this.camSys.snapBehind(this.physics.x, this.physics.y, this.physics.z, this.physics.heading);
      }
    }
  }

  public unlockAudio(): void {
    this.audio.unlock();
  }

  public setTouchInput(partial: Partial<VirtualTouchInput>): void {
    this.input.setTouchInput(partial);
  }

  public cycleCamera(): CameraMode {
    const idx = CAMERA_MODES.indexOf(this.camSys.mode);
    this.camSys.mode = CAMERA_MODES[(idx + 1) % CAMERA_MODES.length];
    return this.camSys.mode;
  }

  public setHudDensity(density: HudDensity): void {
    this.hudDensity = density;
  }

  public setRadioEnabled(enabled: boolean): void {
    this.audio.setRadioEnabled(enabled);
  }

  public enterPhotoMode(): void {
    this.photoState = { ...this.photoState, active: true, hideHud: false };
    this.camSys.photoActive = true;
    this.camSys.photoFov = this.photoState.fov;
    this.camSys.photoYaw = this.physics.heading + 0.65;
  }

  public exitPhotoMode(): void {
    this.photoState = { ...this.photoState, active: false, hideHud: false };
    this.camSys.photoActive = false;
  }

  public setPhotoModeParams(partial: Partial<PhotoModeState>): void {
    this.photoState = { ...this.photoState, ...partial };
    if (typeof partial.fov === 'number') {
      this.camSys.photoFov = Math.max(24, Math.min(92, partial.fov));
    }
  }

  public capturePhotoDataUrl(): string {
    const url = this.rendererSys.captureDataUrl();
    if (url && this.callbacks.onPhotoCapture) {
      this.callbacks.onPhotoCapture(url);
    }
    return url;
  }

  public enterReplayMode(): void {
    if (this.replayFrames.length < 10) return;
    this.replayActive = true;
    this.replayPlaying = true;
    this.replayCursor = 0;
  }

  public exitReplayMode(): void {
    this.replayActive = false;
    this.replayPlaying = false;
  }

  public setReplayControl(opts: {
    playing?: boolean;
    speed?: 0.25 | 0.5 | 1 | 2;
    progress?: number;
    cameraPreset?: CameraMode;
  }): void {
    if (typeof opts.playing === 'boolean') this.replayPlaying = opts.playing;
    if (opts.speed) this.replaySpeed = opts.speed;
    if (typeof opts.progress === 'number' && this.replayFrames.length > 1) {
      this.replayCursor = Math.max(
        0,
        Math.min(this.replayFrames.length - 1, opts.progress * (this.replayFrames.length - 1)),
      );
    }
    if (opts.cameraPreset) this.replayCameraPreset = opts.cameraPreset;
  }

  public teleportTo(x: number, z: number, heading = 0): void {
    this.physics = createInitialPhysicsState(x, z, heading, this.activeSpec);
    this.prevX = x;
    this.prevY = this.physics.y;
    this.prevZ = z;
    this.prevHeading = heading;
    this.playerRig.root.position.set(x, this.physics.y, z);
    this.playerRig.root.rotation.y = heading;
    this.camSys.snapBehind(x, this.physics.y, z, heading);
  }

  public resetPlayerVehicle(): void {
    const nearestRoadX = ROAD_GRID_LINES.reduce((best, r) =>
      Math.abs(r - this.physics.x) < Math.abs(best - this.physics.x) ? r : best,
    );
    const x = Math.abs(nearestRoadX - this.physics.x) < 40 ? nearestRoadX : this.physics.x;
    this.physics.x = x;
    this.physics.vx = 0;
    this.physics.vz = 0;
    this.physics.vy = 0;
    this.physics.y = 0;
    this.physics.angularVel = 0;
    this.physics.speedKmh = 0;
    this.physics.speedMs = 0;
    this.physics.tirePunctureTimer = 0;
    this.physics.damage = Math.max(0, this.physics.damage - 0.15);
  }

  public triggerPursuitDemo(): void {
    this.audio.unlock();
    addHeat(this.police, 180);
    this.showRadioBanner('Dispatch: APB issued on modified street vehicle. Units closing in.');
  }

  private showActivityCallout(msg: string): void {
    this.activityCallout = msg;
    this.activityCalloutTimer = 3.2;
  }

  private showRadioBanner(msg: string): void {
    this.radioBanner = msg;
    this.radioBannerTimer = 4.6;
  }

  public startEvent(event: RaceEventDef): void {
    this.audio.unlock();
    this.activeEvent = event;
    this.replayActive = false;
    this.photoState.active = false;
    this.clearAiRacers();
    this.clearGhostRig();
    this.eventCountdown = event.type === 'drag' ? 0 : 3.0;
    this.lastBeepSec = 3;
    for (const marker of this.city.eventMarkers.values()) {
      marker.visible = false;
    }
    this.raceTimer = 0;
    this.playerCheckpoint = 0;
    this.playerLap = 1;
    this.racePeakSpeed = 0;
    this.ghostRecording = [];
    this.ghostSampleAccum = 0;
    this.ghostDeltaMs = null;
    this.dragState = event.type === 'drag' ? createInitialDragState() : null;
    this.extractionState = null;

    this.physics = createInitialPhysicsState(event.startPos.x, event.startPos.z, event.startHeading, this.activeSpec);
    this.prevX = event.startPos.x;
    this.prevY = 0;
    this.prevZ = event.startPos.z;
    this.prevHeading = event.startHeading;
    this.playerRig.root.position.set(event.startPos.x, 0, event.startPos.z);
    this.playerRig.root.rotation.y = event.startHeading;

    // Load IndexedDB Ghost Car for time-trial, drift, drag
    if (event.type === 'time-trial' || event.type === 'drift' || event.type === 'drag') {
      loadGhostRun(event.id)
        .then((run) => {
          if (!run || !this.activeEvent || this.activeEvent.id !== event.id || run.frames.length < 4) return;
          this.ghostPlayback = run.frames;
          this.ghostBestTime = run.timeSec;
          const gSpec = getVehicleSpec(run.vehicleId);
          const gCustom = createDefaultCustomization(gSpec);
          gCustom.paintColor = '#22d3ee';
          gCustom.paintAccent = '#e0f2fe';
          gCustom.neonEnabled = true;
          this.ghostRig = buildVehicleMesh(gSpec, gCustom, { hideBeams: true });
          this.ghostRig.bodyPaintMat.transparent = true;
          this.ghostRig.bodyPaintMat.opacity = 0.42;
          this.scene.add(this.ghostRig.root);
        })
        .catch(() => {});
    }

    if (event.type === 'drag') {
      this.dragStartX = event.startPos.x;
      this.dragStartZ = event.startPos.z;
      this.dragOpponentTime = Math.max(9.2, (event.targetTime ?? 11.8) + (Math.random() - 0.5) * 0.8);
    }

    if (event.type === 'interception') {
      this.police = createInitialPoliceSystem();
      addHeat(this.police, 270);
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
      this.police = createInitialPoliceSystem();
      addHeat(this.police, 180);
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
        this.applyRigLighting(rig, this.save.settings.weather);
        rig.root.position.set(rx, 0, rz);
        rig.root.rotation.y = event.startHeading;
        this.scene.add(rig.root);
        this.aiRigs.set(racer.id, rig);
      }
    }

    this.updateCheckpointGate();
    this.setMode('driving');
    this.camSys.snapBehind(event.startPos.x, 0, event.startPos.z, event.startHeading);
    this.callbacks.onRadioEvent?.('race-start', `${event.name} (${event.type}) in ${event.district}`);
  }

  public abortEvent(): void {
    this.activeEvent = null;
    this.dragState = null;
    this.extractionState = null;
    this.checkpointGate.visible = false;
    this.nextCheckpointGate.visible = false;
    this.racingLineMesh.visible = false;
    this.cornerChevronGroup.visible = false;
    this.lockupBeacon.visible = false;
    this.extractBeacon.visible = false;
    for (const marker of this.city.eventMarkers.values()) {
      marker.visible = true;
    }
    this.clearAiRacers();
    this.clearGhostRig();
  }

  private clearGhostRig(): void {
    if (this.ghostRig) {
      this.scene.remove(this.ghostRig.root);
      this.ghostRig.dispose();
      this.ghostRig = null;
    }
    this.ghostPlayback = [];
    this.ghostDeltaMs = null;
  }

  private clearAiRacers(): void {
    for (const rig of this.aiRigs.values()) {
      this.scene.remove(rig.root);
      rig.dispose();
    }
    this.aiRigs.clear();
    this.aiRacers = [];
  }

  private updateCheckpointGate(): void {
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
      // Speed-coded GPS ribbon: cyan -> amber -> rose braking zone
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

  private scheduleNextFrame(): void {
    if (this.disposed) return;
    if (this.rendererSys.isSoftwareGl) {
      this.isTimeoutFrame = true;
      const gl = this.rendererSys.renderer.getContext() as WebGL2RenderingContext;
      const sync = gl?.fenceSync ? gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0) : null;
      gl?.flush();
      const poll = () => {
        if (this.disposed) {
          if (sync) gl.deleteSync(sync);
          return;
        }
        const state = sync && gl.getSyncParameter(sync, gl.SYNC_STATUS);
        if (sync && state === gl.UNSIGNALED) {
          this.frameId = window.setTimeout(poll, 5);
        } else {
          if (sync) gl.deleteSync(sync);
          this.frameId = window.setTimeout(this.tick, 80);
        }
      };
      this.frameId = window.setTimeout(poll, 5);
    } else {
      this.isTimeoutFrame = false;
      this.frameId = requestAnimationFrame(this.tick);
    }
  }

  private tick = (): void => {
    if (this.disposed) return;
    const now = performance.now();
    const rawDtMs = Math.max(1, now - this.lastTimeMs);
    const rawDt = rawDtMs / 1000;
    this.lastTimeMs = now;
    const dt = Math.min(rawDt, 0.05);
    this.elapsedSec += dt;

    this.fpsAccum += rawDt;
    this.fpsFrames += 1;
    if (this.fpsAccum >= 0.6) {
      this.currentFps = Math.round(this.fpsFrames / this.fpsAccum);
      this.fpsAccum = 0;
      this.fpsFrames = 0;
    }

    this.rendererSys.updateAdaptiveScale(rawDtMs, now);

    // Animate airport overhead jet smoothly in all outdoor modes
    if (this.overheadJet && this.mode !== 'garage') {
      const jx = ((this.elapsedSec * 58) % 1800) - 900;
      this.overheadJet.position.set(jx, 138 + Math.sin(this.elapsedSec * 0.4) * 4, 460);
    }

    if (this.mode === 'garage') {
      this.camSys.updateGarage(dt, this.isDraggingGarage);
      this.rendererSys.render();
      this.scheduleNextFrame();
      return;
    }

    if (this.mode === 'title') {
      const carX = 0;
      const carZ = -78;
      const heading = 0.42;
      this.physics.x = carX;
      this.physics.z = carZ;
      this.physics.heading = heading;
      this.playerRig.root.position.set(carX, 0, carZ);
      this.playerRig.root.rotation.y = heading;
      this.camSys.updateTitleShowcase(dt, this.elapsedSec, carX, carZ, heading);
      this.trafficSys.update(dt, this.physics, false);
      this.city.updatePedestrians(dt, this.elapsedSec, carX, carZ);
      this.city.updateTrafficSignals(this.elapsedSec);
      this.envSys.update(dt, this.elapsedSec, carX, carZ, this.rendererSys.bloomPass);
      this.rendererSys.render();
      this.scheduleNextFrame();
      return;
    }

    if (this.mode === 'paused') {
      const pInput = this.input.poll();
      if (pInput.pause) this.callbacks.onPauseRequest();
      this.audio.updateFrame({
        spec: this.activeSpec,
        rpm: this.physics.rpm,
        turboSpool: 0,
        isDrifting: false,
        driftIntensity: 0,
        nitrousActive: false,
        heatLevel: 0,
        active: false,
        rainIntensity: 0,
        time: this.elapsedSec,
      });
      this.rendererSys.render();
      this.scheduleNextFrame();
      return;
    }

    // Photo Mode pauses simulation while letting user orbit freely
    if (this.photoState.active) {
      const pInput = this.input.poll();
      if (pInput.photoMode || pInput.pause) {
        this.exitPhotoMode();
      }
      this.camSys.updatePhotoMode(this.physics.x, this.physics.y, this.physics.z);
      this.rendererSys.render();
      this.hudTimer += dt;
      if (this.hudTimer >= 0.08) {
        this.hudTimer = 0;
        this.emitHudSnapshot(null);
      }
      this.scheduleNextFrame();
      return;
    }

    // Replay Theater playback
    if (this.replayActive && this.replayFrames.length > 1) {
      const rInput = this.input.poll();
      if (rInput.pause) this.exitReplayMode();
      if (this.replayPlaying) {
        this.replayCursor += dt * 60 * this.replaySpeed;
        if (this.replayCursor >= this.replayFrames.length - 1) {
          this.replayCursor = 0;
        }
      }
      const f = this.replayFrames[Math.floor(this.replayCursor)];
      if (f) {
        this.playerRig.root.position.set(f.x, f.y, f.z);
        this.playerRig.root.rotation.y = f.heading;
        this.playerRig.bodyGroup.rotation.x = this.playerRig.isBike ? -f.wheelieAngle : f.pitch;
        this.playerRig.bodyGroup.rotation.z = this.playerRig.isBike ? f.bikeLean : f.roll;
        for (const w of this.playerRig.wheels) w.rotation.x = -f.wheelSpin;
        for (const fp of this.playerRig.frontWheelPivots) fp.rotation.y = f.steer;
        for (const bm of this.playerRig.brakeLightMats) bm.emissiveIntensity = f.braking ? 5.2 : 1.8;
        const fakeState: VehiclePhysicsState = {
          ...this.physics,
          x: f.x,
          y: f.y,
          z: f.z,
          heading: f.heading,
          speedKmh: f.speedKmh,
          steerAngle: f.steer,
          nitrousActive: f.nitrousActive,
        };
        this.camSys.updateDriving(dt, this.elapsedSec, fakeState, 0, this.replayCameraPreset);
      }
      this.rendererSys.render();
      this.hudTimer += dt;
      if (this.hudTimer >= 0.08) {
        this.hudTimer = 0;
        this.emitHudSnapshot(null);
      }
      this.scheduleNextFrame();
      return;
    }

    // Brief cinematic hit-stop on Pursuit Breaker takedowns & stunt slams
    const simDt = this.hitStopTimer > 0 ? dt * 0.25 : dt;
    if (this.hitStopTimer > 0) this.hitStopTimer = Math.max(0, this.hitStopTimer - dt);

    // Poll player input
    const input = this.input.poll();
    if (input.pause) this.callbacks.onPauseRequest();
    if (input.cameraCycle) this.cycleCamera();
    if (input.reset) this.resetPlayerVehicle();
    if (input.muteToggle) this.callbacks.onMuteToggle();
    if (input.photoMode) this.enterPhotoMode();
    if (input.flashLights) this.headlightFlashTimer = 0.28;
    if (input.radioToggle) {
      const nextRadio = !(this.save.settings.radioEnabled ?? true);
      this.audio.setRadioEnabled(nextRadio);
      this.showRadioBanner(nextRadio ? 'Synthwave Radio: ON' : 'Synthwave Radio: MUTED');
    }

    // Tick HUD callouts
    if (this.activityCalloutTimer > 0) {
      this.activityCalloutTimer -= dt;
      if (this.activityCalloutTimer <= 0) this.activityCallout = null;
    }
    if (this.radioBannerTimer > 0) {
      this.radioBannerTimer -= dt;
      if (this.radioBannerTimer <= 0) this.radioBanner = null;
    }
    if (this.repairFlashTimer > 0) this.repairFlashTimer -= dt;
    if (this.repairCooldown > 0) this.repairCooldown -= dt;
    if (this.headlightFlashTimer > 0) this.headlightFlashTimer -= dt;
    if (this.backfireCooldown > 0) this.backfireCooldown -= dt;

    // Backfire pop on sharp throttle lift-off at high RPM
    if (
      this.lastThrottle > 0.7 &&
      input.throttle < 0.15 &&
      this.physics.rpm > this.activeSpec.handling.redlineRpm * 0.68 &&
      this.backfireCooldown <= 0
    ) {
      this.audio.playBackfire();
      const bx = Math.sin(this.physics.heading) * 2.15;
      const bz = Math.cos(this.physics.heading) * 2.15;
      this.particleSys.emitBackfire(this.physics.x + bx, 0.44, this.physics.z + bz, bx * 0.4, bz * 0.4);
      this.backfireCooldown = 0.42;
    }
    this.lastThrottle = input.throttle;

    // Nearby event quick-interact in free roam
    let nearbyEvent: RaceEventDef | null = null;
    if (!this.activeEvent) {
      for (const ev of RACE_EVENTS) {
        const d = Math.hypot(this.physics.x - ev.startPos.x, this.physics.z - ev.startPos.z);
        if (d < 16) {
          nearbyEvent = ev;
          break;
        }
      }
      if (nearbyEvent && input.interact) {
        this.callbacks.onNearbyEventInteract(nearbyEvent.id);
      }
    }

    // Slipstream drafting check against AI racers & traffic
    const leadPositions = [
      ...this.aiRacers.map((r) => ({ x: r.x, z: r.z })),
      ...this.trafficSys.cars.map((t) => ({ x: t.x, z: t.z })),
    ];
    const draftFactor = computeDraftFactor(
      this.physics.x,
      this.physics.z,
      this.physics.heading,
      this.physics.speedMs,
      leadPositions,
    );

    const owned = this.save.ownedVehicles[this.save.selectedVehicleId];
    const stats = computeVehicleStats(
      this.activeSpec,
      owned
        ? owned.upgrades
        : {
            engine: 0,
            turbo: 0,
            ecu: 0,
            intake: 0,
            exhaust: 0,
            gearbox: 0,
            suspension: 0,
            brakes: 0,
            tires: 0,
            differential: 0,
            nitrous: 0,
          },
    );

    // Deterministic 120Hz fixed-timestep physics accumulator with frame interpolation
    this.accumulator = Math.min(0.15, this.accumulator + simDt);
    const lockCar =
      this.eventCountdown > 0 ||
      (this.dragState !== null && (this.dragState.phase === 'staging' || this.dragState.phase === 'countdown'));

    while (this.accumulator >= FIXED_PHYSICS_DT) {
      this.prevX = this.physics.x;
      this.prevY = this.physics.y;
      this.prevZ = this.physics.z;
      this.prevHeading = this.physics.heading;

      const stepRes = stepVehiclePhysics(this.physics, {
        dt: FIXED_PHYSICS_DT,
        spec: this.activeSpec,
        stats,
        input,
        weather: this.save.settings.weather,
        manualTransmission: this.save.settings.manualTransmission,
        colliderGrid: this.colliderGrid,
        disableMovement: lockCar,
        draftFactor,
      });

      if (stepRes.collided && stepRes.impactSpeed > 4.5) {
        this.camSys.addTrauma(Math.min(0.6, stepRes.impactSpeed / 30));
        this.audio.playCollision(stepRes.impactSpeed);
        this.input.triggerRumble(0.35, Math.min(1, stepRes.impactSpeed / 26), 130);
        if (!this.activeEvent) addHeat(this.police, 10);
        this.particleSys.emitSparks(this.physics.x, 0.7, this.physics.z, 8, 0xfbbf24);
      }
      if (stepRes.landed && this.physics.lastLandingImpact > 0.35) {
        this.camSys.addTrauma(this.physics.lastLandingImpact * 0.45);
        this.input.triggerRumble(0.25, 0.55, 110);
        this.audio.playCollision(this.physics.lastLandingImpact * 14);
      }
      if (stepRes.gearChanged) {
        this.audio.playShiftPop();
      }
      this.accumulator -= FIXED_PHYSICS_DT;
    }

    const alpha = Math.max(0, Math.min(1, this.accumulator / FIXED_PHYSICS_DT));
    const renderX = THREE.MathUtils.lerp(this.prevX, this.physics.x, alpha);
    const renderY = THREE.MathUtils.lerp(this.prevY, this.physics.y, alpha);
    const renderZ = THREE.MathUtils.lerp(this.prevZ, this.physics.z, alpha);
    let headingDiff = this.physics.heading - this.prevHeading;
    while (headingDiff > Math.PI) headingDiff -= Math.PI * 2;
    while (headingDiff < -Math.PI) headingDiff += Math.PI * 2;
    const renderHeading = this.prevHeading + headingDiff * alpha;

    if (this.physics.speedKmh > this.racePeakSpeed) {
      this.racePeakSpeed = this.physics.speedKmh;
    }

    // Open-world activities (Speed Traps, Drift Zones, Stunt Ramps, Repair Stations, Pursuit Breakers, Billboards)
    this.updateWorldActivities(simDt, Boolean(input.horn || input.flashLights));

    // Countdown & active race timer
    if (this.activeEvent && this.activeEvent.type !== 'drag') {
      if (this.eventCountdown > 0) {
        this.eventCountdown = Math.max(0, this.eventCountdown - simDt);
        const ceil = Math.ceil(this.eventCountdown);
        if (ceil < this.lastBeepSec && ceil >= 0) {
          this.lastBeepSec = ceil;
          this.audio.playCountdownBeep(ceil === 0);
        }
      } else {
        this.raceTimer += simDt;
      }
    }

    // Record & play back Ghost Car for time-trial / drift / drag
    if (this.activeEvent && this.eventCountdown <= 0) {
      this.ghostSampleAccum += simDt;
      if (this.ghostSampleAccum >= 0.08) {
        this.ghostSampleAccum = 0;
        this.ghostRecording.push({
          t: this.raceTimer,
          x: this.physics.x,
          y: this.physics.y,
          z: this.physics.z,
          heading: this.physics.heading,
        });
      }
      if (this.ghostRig && this.ghostPlayback.length > 1) {
        let gf = this.ghostPlayback[this.ghostPlayback.length - 1];
        for (let i = 0; i < this.ghostPlayback.length; i++) {
          if (this.ghostPlayback[i].t >= this.raceTimer) {
            gf = this.ghostPlayback[i];
            break;
          }
        }
        this.ghostRig.root.position.set(gf.x, gf.y, gf.z);
        this.ghostRig.root.rotation.y = gf.heading;
        const dGhost = Math.hypot(this.physics.x - gf.x, this.physics.z - gf.z);
        const ahead =
          (this.physics.x - gf.x) * -Math.sin(this.physics.heading) +
          (this.physics.z - gf.z) * -Math.cos(this.physics.heading);
        this.ghostDeltaMs = Math.round(((ahead >= 0 ? -1 : 1) * dGhost * 1000) / Math.max(12, this.physics.speedMs));
      }
    }

    // Drag race logic
    if (this.activeEvent?.type === 'drag' && this.dragState) {
      const distM = Math.hypot(this.physics.x - this.dragStartX, this.physics.z - this.dragStartZ);
      const rpmNorm =
        (this.physics.rpm - this.activeSpec.handling.idleRpm) /
        Math.max(1, this.activeSpec.handling.redlineRpm - this.activeSpec.handling.idleRpm);
      const prevPhase = this.dragState.phase;
      this.dragState = stepDragRace(
        this.dragState,
        simDt,
        input.throttle,
        rpmNorm,
        distM,
        this.dragOpponentTime,
        402.3,
      );
      if (prevPhase !== this.dragState.phase && this.dragState.phase === 'launched') {
        this.audio.playCountdownBeep(true);
      }
      if (this.aiRacers[0]) {
        const opp = this.aiRacers[0];
        const fwdX = -Math.sin(this.activeEvent.startHeading);
        const fwdZ = -Math.cos(this.activeEvent.startHeading);
        const rightX = Math.cos(this.activeEvent.startHeading);
        const rightZ = -Math.sin(this.activeEvent.startHeading);
        opp.x = this.dragStartX + rightX * 5.6 + fwdX * (this.dragState.opponentProgress * 402.3);
        opp.z = this.dragStartZ + rightZ * 5.6 + fwdZ * (this.dragState.opponentProgress * 402.3);
        opp.speedKmh = this.dragState.phase === 'launched' ? 210 + this.dragState.opponentProgress * 120 : 0;
        opp.wheelSpin += (opp.speedKmh / 3.6) * simDt * 2.5;
      }
      if (this.dragState.phase === 'finished') {
        const won = (this.dragState.finishTime ?? 99) <= this.dragOpponentTime;
        this.finishCurrentEvent({
          position: won ? 1 : 2,
          finishTimeSec: this.dragState.finishTime ?? 12,
          reactionTimeMs: this.dragState.reactionTimeMs,
        });
      }
    }

    // Extraction mode logic
    if (this.activeEvent?.type === 'extraction' && this.extractionState?.active) {
      this.extractionState.timeRemaining = Math.max(0, this.extractionState.timeRemaining - simDt);
      const distLock = Math.hypot(
        this.physics.x - this.extractionState.lockupPos.x,
        this.physics.z - this.extractionState.lockupPos.z,
      );
      const distExt = Math.hypot(
        this.physics.x - this.extractionState.extractionPos.x,
        this.physics.z - this.extractionState.extractionPos.z,
      );
      if (!this.extractionState.recovered && distLock < 18) {
        this.extractionState.recovered = true;
        this.extractionState.phase = 'extract';
        this.lockupBeacon.visible = false;
        this.extractBeacon.visible = true;
        this.audio.playCountdownBeep(true);
        addHeat(this.police, 95);
      } else if (this.extractionState.recovered && distExt < 22) {
        this.extractionState.phase = 'escaped';
        this.extractionState.active = false;
        this.finishCurrentEvent({ position: 1, finishTimeSec: this.raceTimer, extractionSuccess: true });
      } else if (this.extractionState.timeRemaining <= 0) {
        this.extractionState.phase = 'failed';
        this.extractionState.active = false;
        this.finishCurrentEvent({ position: 2, finishTimeSec: this.raceTimer, extractionSuccess: false });
      }
      this.extractionState.rivalDistanceM = Math.round(this.extractionState.recovered ? distExt : distLock);
    }

    // Standard checkpoint progression
    if (
      this.activeEvent &&
      this.activeEvent.type !== 'drag' &&
      this.activeEvent.type !== 'extraction' &&
      this.eventCountdown <= 0
    ) {
      const cps = this.activeEvent.checkpoints;
      const cp = cps[this.playerCheckpoint % cps.length];
      if (Math.hypot(this.physics.x - cp.x, this.physics.z - cp.z) < 24) {
        this.playerCheckpoint += 1;
        this.audio.playCountdownBeep(false);
        if (this.playerCheckpoint >= cps.length) {
          const isLapRace = this.activeEvent.type === 'circuit' || this.activeEvent.type === 'rival';
          if (isLapRace && this.playerLap < this.activeEvent.laps) {
            this.playerLap += 1;
            this.playerCheckpoint = 0;
          } else {
            const finalDrift = bankPendingDriftScore(this.physics);
            const finishedAhead = this.aiRacers.filter((r) => r.finished).length;
            const wonByTarget =
              this.activeEvent.type === 'time-trial' || this.activeEvent.type === 'stunt'
                ? this.raceTimer <= (this.activeEvent.targetTime ?? 999)
                : this.activeEvent.type === 'highway-speed'
                  ? this.racePeakSpeed >= (this.activeEvent.targetSpeedKmh ?? 240)
                  : undefined;
            this.finishCurrentEvent({
              position: finishedAhead + 1,
              finishTimeSec: this.raceTimer,
              driftScore: finalDrift,
              didMeetTarget: wonByTarget,
            });
          }
        }
        this.updateCheckpointGate();
      }
    }

    // AI racers (with toggleable fair rubber-banding + player/police/traffic/building awareness)
    if (this.activeEvent && this.activeEvent.type !== 'drag' && this.eventCountdown <= 0) {
      const cpLen = Math.max(1, this.activeEvent.checkpoints.length);
      const pIdx = this.playerCheckpoint % cpLen;
      const cpNow = this.activeEvent.checkpoints[pIdx];
      const cpPrev =
        this.playerCheckpoint === 0 && this.playerLap === 1
          ? this.activeEvent.startPos
          : this.activeEvent.checkpoints[(pIdx - 1 + cpLen) % cpLen];
      const segDx = cpNow ? cpNow.x - cpPrev.x : 0;
      const segDz = cpNow ? cpNow.z - cpPrev.z : 0;
      const segLenSq = segDx * segDx + segDz * segDz;
      const pT =
        segLenSq > 1
          ? Math.max(0, Math.min(1, ((this.physics.x - cpPrev.x) * segDx + (this.physics.z - cpPrev.z) * segDz) / segLenSq))
          : 0;
      const playerProgress = (this.playerLap - 1) * cpLen + this.playerCheckpoint + pT;
      const isLapRace = this.activeEvent.type === 'circuit' || this.activeEvent.type === 'rival';

      const sharedHazards: { x: number; z: number }[] = [];
      for (const u of this.police.units) sharedHazards.push({ x: u.x, z: u.z });
      for (const tc of this.trafficSys.cars) {
        if (Math.hypot(tc.x - this.physics.x, tc.z - this.physics.z) < 160) {
          sharedHazards.push({ x: tc.x, z: tc.z });
        }
      }

      for (const r of this.aiRacers) {
        const localColliders = this.colliderGrid.query(r.x, r.z, 26);
        stepAiRacer(
          r,
          this.activeEvent.checkpoints,
          this.activeEvent.laps,
          isLapRace,
          simDt,
          this.raceTimer,
          playerProgress,
          this.save.settings.difficulty,
          this.aiRacers,
          this.activeEvent.startPos,
          this.save.settings.rubberBanding ?? true,
          {
            playerPos: { x: this.physics.x, z: this.physics.z },
            hazards: sharedHazards,
            colliders: localColliders,
          },
        );
        const dx = this.physics.x - r.x;
        const dz = this.physics.z - r.z;
        const dist = Math.hypot(dx, dz);
        if (dist > 0.01 && dist < 3.4) {
          const nx = dx / dist;
          const nz = dz / dist;
          const push = (3.4 - dist) * 0.55;
          this.physics.x += nx * push;
          this.physics.z += nz * push;
          r.x -= nx * push * 0.7;
          r.z -= nz * push * 0.7;
          this.camSys.addTrauma(0.16);
          this.audio.playCollision(8);
        }
      }
    }

    // Check alley/underpass cover for accelerated LOS police cooldown
    const distInfo = getDistrictAt(this.physics.x, this.physics.z);
    const inCover =
      distInfo.id === 'neon-quarter' && this.physics.speedKmh < 120 && Math.abs(this.physics.x % 240) > 16;

    const polRes = stepPoliceSystem(
      this.police,
      this.physics,
      simDt,
      this.save.settings.difficulty,
      Boolean(this.activeEvent && this.activeEvent.type !== 'interception' && this.activeEvent.type !== 'extraction'),
      inCover,
      this.city.colliders,
    );
    this.spikeWarning = polRes.spikeWarning;
    if (polRes.spikeHit) {
      this.camSys.addTrauma(0.45);
      this.input.triggerRumble(0.8, 0.9, 260);
      this.particleSys.emitSparks(this.physics.x, 0.3, this.physics.z, 12, 0xf43f5e);
      this.showActivityCallout('SPIKE STRIP HIT! Tires puncturing');
    }
    if (polRes.rammed) {
      this.camSys.addTrauma(0.35);
      this.audio.playCollision(polRes.ramImpact);
      this.input.triggerRumble(0.5, 0.85, 160);
    }
    if (polRes.escaped) {
      this.audio.playResultCue(true);
      this.callbacks.onPursuitEscaped(polRes.escapeBonusCash);
      this.callbacks.onRadioEvent?.('escaped', `Escaped pursuit with $${polRes.escapeBonusCash} bonus`);
    }
    if (polRes.busted) {
      this.audio.playResultCue(false);
      if (this.activeEvent) {
        this.finishCurrentEvent({
          position: this.aiRacers.length + 1,
          finishTimeSec: this.raceTimer,
          busted: true,
        });
      } else {
        const penalty = Math.min(this.save.cash, Math.max(1000, Math.round(this.save.cash * 0.1)));
        this.callbacks.onFreeRoamBusted(penalty);
      }
    }

    // Update traffic & near misses
    const trRes = this.trafficSys.update(simDt, this.physics, true);
    if (trRes.collided) {
      this.camSys.addTrauma(0.25);
      this.audio.playCollision(trRes.impactSpeed);
      this.input.triggerRumble(0.35, 0.65, 120);
      this.particleSys.emitSparks(this.physics.x, 0.65, this.physics.z, 6, 0xf59e0b);
      if (!this.activeEvent) addHeat(this.police, 14);
    }
    if (trRes.nearMiss) {
      this.nearMissCount += 1;
      this.physics.nitrous = Math.min(1, this.physics.nitrous + 0.08);
      this.showActivityCallout(`NEAR MISS! +$150 (+NOS)`);
      this.callbacks.onWorldActivityBonus?.(150, 'Near Miss');
    }

    // Sample Replay Theater ring buffer (~60Hz)
    this.replaySampleAccum += simDt;
    if (this.replaySampleAccum >= 1 / 60) {
      this.replaySampleAccum = 0;
      this.replayFrames.push({
        t: this.elapsedSec,
        x: this.physics.x,
        y: this.physics.y,
        z: this.physics.z,
        heading: this.physics.heading,
        pitch: this.physics.suspensionPitch,
        roll: this.physics.suspensionRoll,
        steer: this.physics.steerAngle,
        speedKmh: this.physics.speedKmh,
        nitrousActive: this.physics.nitrousActive,
        braking: this.physics.braking,
        wheelSpin: this.physics.wheelSpin,
        bikeLean: this.physics.bikeLean ?? 0,
        wheelieAngle: this.physics.wheelieAngle ?? 0,
      });
      if (this.replayFrames.length > MAX_REPLAY_FRAMES) {
        this.replayFrames.shift();
      }
    }

    // Sync visuals, decals, particles, camera, environment
    this.syncPlayerVisuals(renderX, renderY, renderZ, renderHeading);
    this.syncPoliceVisuals();
    this.syncAiVisuals();
    this.city.updatePedestrians(simDt, this.elapsedSec, renderX, renderZ);
    this.city.updateTrafficSignals(this.elapsedSec);
    if (this.save.settings.weather === 'heavy-rain') {
      this.thunderTimer -= simDt;
      if (this.thunderTimer <= 0) {
        this.audio.playThunder();
        this.thunderTimer = 14 + Math.random() * 12;
      }
    } else {
      this.thunderTimer = 14;
    }
    this.particleSys.update(
      simDt,
      this.camSys.camera.quaternion,
      renderX,
      renderZ,
      this.save.settings.weather,
      true,
    );
    this.camSys.updateDriving(dt, this.elapsedSec, this.physics, this.save.settings.cameraShakeScale);
    this.envSys.update(dt, this.elapsedSec, renderX, renderZ, this.rendererSys.bloomPass);

    // Pulse event marker rings & aviation beacons
    for (const mg of this.city.eventMarkers.values()) mg.rotation.y += simDt * 0.8;
    const beaconOn = Math.sin(this.elapsedSec * 3.2) > 0.25;
    for (const b of this.city.beaconLights) b.visible = beaconOn;

    // Spatialized procedural audio update
    let nearestPolOffset: { dx: number; dz: number } | null = null;
    let bestPolD = Infinity;
    for (const u of this.police.units) {
      const dx = u.x - this.physics.x;
      const dz = u.z - this.physics.z;
      const d = Math.hypot(dx, dz);
      if (d < bestPolD) {
        bestPolD = d;
        nearestPolOffset = { dx, dz };
      }
    }
    const rainInt =
      this.save.settings.weather === 'heavy-rain' ? 1 : this.save.settings.weather === 'light-rain' ? 0.5 : 0;
    this.audio.updateFrame({
      spec: this.activeSpec,
      rpm: this.physics.rpm,
      turboSpool: this.physics.turboSpool,
      isDrifting: this.physics.isDrifting,
      driftIntensity: Math.min(1, this.physics.driftAngleDeg / 45),
      nitrousActive: this.physics.nitrousActive,
      heatLevel: this.police.heatLevel,
      active: this.mode === 'driving',
      rainIntensity: rainInt,
      time: this.elapsedSec,
      speedKmh: this.physics.speedKmh,
      surface: this.physics.surface,
      nearestPoliceOffset: nearestPolOffset,
      chopperActive: this.police.chopperActive,
      hornActive: Boolean(input.horn),
    });

    // Periodic ambient co-pilot radio check-in when enabled
    if (
      this.save.settings.aiRadioEnabled &&
      this.elapsedSec - this.lastRadioPingSec > 42 &&
      (this.police.heatLevel >= 2 || this.physics.speedKmh > 250)
    ) {
      this.lastRadioPingSec = this.elapsedSec;
      this.callbacks.onRadioEvent?.(
        this.police.heatLevel >= 2 ? 'pursuit' : 'high-speed',
        `Heat ${this.police.heatLevel} in ${distInfo.name} at ${Math.round(this.physics.speedKmh)} km/h`,
      );
    }

    // Save accumulated distance periodically
    this.distSaveTimer += dt;
    if (this.distSaveTimer >= 3.0) {
      const deltaM = this.physics.distanceTraveledM - this.lastSavedDistM;
      if (deltaM > 15) {
        this.lastSavedDistM = this.physics.distanceTraveledM;
        this.callbacks.onDistanceTick(deltaM / 1000, this.racePeakSpeed);
      }
      this.distSaveTimer = 0;
    }

    this.hudTimer += dt;
    if (this.hudTimer >= 0.08) {
      this.hudTimer = 0;
      this.emitHudSnapshot(nearbyEvent);
    }

    this.rendererSys.render();
    this.scheduleNextFrame();
  };

  private updateWorldActivities(dt: number, honkOrFlash: boolean): void {
    const px = this.physics.x;
    const pz = this.physics.z;

    // 1. Speed Traps
    for (const tr of SPEED_TRAPS) {
      const cd = this.trapCooldowns.get(tr.id) ?? 0;
      if (cd > 0) {
        this.trapCooldowns.set(tr.id, cd - dt);
        continue;
      }
      if (Math.hypot(px - tr.x, pz - tr.z) < 12 && this.physics.speedKmh > 120) {
        this.trapCooldowns.set(tr.id, 12);
        const speed = Math.round(this.physics.speedKmh);
        const beat = speed >= tr.targetKmh;
        this.showActivityCallout(
          beat ? `SPEED TRAP: ${speed} km/h! +$${tr.rewardCash.toLocaleString()}` : `TRAP: ${speed} / ${tr.targetKmh} km/h`,
        );
        if (beat) {
          this.audio.playResultCue(true);
          this.callbacks.onWorldActivityBonus?.(tr.rewardCash, `${tr.name} Trap`);
        } else {
          this.audio.playCountdownBeep(false);
        }
      }
    }

    // 2. Drift Zones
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
      if (this.physics.isDrifting) {
        this.driftZoneScore += this.physics.speedKmh * 9 * dt;
      }
    } else if (this.driftZoneId) {
      const finished = DRIFT_ZONES.find((z) => z.id === this.driftZoneId);
      if (finished && this.driftZoneScore >= finished.targetScore) {
        this.audio.playResultCue(true);
        this.showActivityCallout(`DRIFT ZONE CLEARED: ${Math.round(this.driftZoneScore)} pts! +$${finished.rewardCash}`);
        this.callbacks.onWorldActivityBonus?.(finished.rewardCash, finished.name);
      }
      this.driftZoneId = null;
      this.driftZoneScore = 0;
    }

    // 3. Stunt Ramps
    for (const rp of STUNT_RAMPS) {
      const cd = this.rampCooldowns.get(rp.id) ?? 0;
      if (cd > 0) {
        this.rampCooldowns.set(rp.id, cd - dt);
        continue;
      }
      if (Math.hypot(px - rp.x, pz - rp.z) < 7.5 && this.physics.grounded && this.physics.speedKmh > 75) {
        this.rampCooldowns.set(rp.id, 4);
        this.physics.vy = Math.min(18, 6.5 + this.physics.speedMs * 0.22);
        this.physics.grounded = false;
        this.camSys.addTrauma(0.28);
        this.showActivityCallout(`STUNT AIR: ${rp.name}! +$${rp.rewardCash}`);
        this.callbacks.onWorldActivityBonus?.(rp.rewardCash, rp.name);
      }
    }

    // 4. Drive-through Repair & NOS Stations
    if (this.repairCooldown <= 0) {
      for (const st of REPAIR_STATIONS) {
        if (Math.hypot(px - st.x, pz - st.z) < 8.5) {
          this.physics.damage = 0;
          this.physics.nitrous = 1.0;
          this.physics.tirePunctureTimer = 0;
          this.repairCooldown = 14;
          this.repairFlashTimer = 0.85;
          this.audio.playResultCue(true);
          this.showActivityCallout(`${st.name}: Repaired & NOS refilled!`);
          break;
        }
      }
    }

    // 5. Destructible Pursuit Breakers
    for (const pb of this.breakerStates) {
      const mesh = this.breakerMeshes.get(pb.id);
      if (pb.collapsed) {
        pb.respawnTimer -= dt;
        if (pb.respawnTimer <= 0) {
          pb.collapsed = false;
          if (mesh) {
            mesh.rotation.z = 0;
            mesh.position.y = 0;
            mesh.visible = true;
          }
        }
        continue;
      }
      if (Math.hypot(px - pb.x, pz - pb.z) < 8.5 && this.physics.speedKmh > 55) {
        pb.collapsed = true;
        pb.respawnTimer = 45;
        if (mesh) {
          mesh.rotation.z = 0.65;
          mesh.position.y = -3.2;
        }
        this.particleSys.emitDebrisBurst(pb.x, 4.5, pb.z, 22, 0x94a3b8);
        this.particleSys.emitSparks(pb.x, 3, pb.z, 14, 0xf97316);
        this.camSys.addTrauma(0.75);
        this.hitStopTimer = 0.22;
        this.input.triggerRumble(0.85, 1.0, 240);
        this.audio.playCollision(28);
        const disabled = triggerPursuitBreaker(this.police, pb.x, pb.z, pb.blastRadius);
        const bonus = Math.max(800, disabled * 1500);
        this.showActivityCallout(`PURSUIT BREAKER! ${disabled > 0 ? `${disabled} cops wrecked` : 'Structure down'} +$${bonus}`);
        this.callbacks.onWorldActivityBonus?.(bonus, 'Pursuit Breaker');
      }
    }

    // 6. Destructible Billboards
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
      if (Math.hypot(px - bb.x, pz - bb.z) < 5.2 && this.physics.speedKmh > 40) {
        st.destroyed = true;
        st.respawn = 60;
        st.mesh.visible = false;
        this.particleSys.emitDebrisBurst(bb.x, 2.5, bb.z, 14, 0xe879f9);
        this.audio.playCollision(16);
        this.camSys.addTrauma(0.32);
        this.showActivityCallout(`SMASH BILLBOARD! +$${bb.rewardCash}`);
        this.callbacks.onWorldActivityBonus?.(bb.rewardCash, 'Billboard Smash');
      }
    }

    // 7. Spontaneous Outrun Challenge when honking/flashing near a rival/traffic in free roam
    this.outrunTargetName = null;
    if (!this.activeEvent && this.trafficSys.cars.length > 0) {
      for (const tc of this.trafficSys.cars) {
        const d = Math.hypot(px - tc.x, pz - tc.z);
        if (d < 22 && tc.currentSpeed > 8) {
          this.outrunTargetName = 'Street Racer';
          if (honkOrFlash) {
            const rivalEvent = RACE_EVENTS.find((e) => e.type === 'rival') ?? RACE_EVENTS[0];
            this.showActivityCallout(`OUTRUN CHALLENGE! Press E for ${rivalEvent.name}`);
            this.callbacks.onNearbyEventInteract(rivalEvent.id);
          }
          break;
        }
      }
    }
  }

  private finishCurrentEvent(extra: {
    position: number;
    finishTimeSec: number;
    driftScore?: number;
    reactionTimeMs?: number | null;
    busted?: boolean;
    extractionSuccess?: boolean;
    didMeetTarget?: boolean;
  }): void {
    if (!this.activeEvent) return;
    const ev = this.activeEvent;

    // Persist Ghost Car run to IndexedDB if PB beaten
    if (
      (ev.type === 'time-trial' || ev.type === 'drift' || ev.type === 'drag') &&
      !extra.busted &&
      this.ghostRecording.length >= 6 &&
      extra.finishTimeSec < this.ghostBestTime
    ) {
      saveGhostRun({
        eventId: ev.id,
        vehicleId: this.activeSpec.id,
        timeSec: extra.finishTimeSec,
        score: extra.driftScore ?? this.physics.driftTotalScore,
        savedAt: new Date().toISOString(),
        frames: this.ghostRecording.slice(0, 900),
      }).catch(() => {});
    }

    const res = evaluateRaceResult(this.save, {
      event: ev,
      position: extra.position,
      totalRacers: this.aiRacers.length + 1,
      finishTimeSec: extra.finishTimeSec,
      driftScore: extra.driftScore ?? this.physics.driftTotalScore,
      reactionTimeMs: extra.reactionTimeMs,
      topSpeedKmh: this.racePeakSpeed,
      heatLevelAtFinish: this.police.heatLevel,
      busted: extra.busted,
      extractionSuccess: extra.extractionSuccess,
      didMeetTarget: extra.didMeetTarget,
    });
    this.audio.playResultCue(res.won);
    this.abortEvent();
    this.callbacks.onRaceFinished(ev, res);
    this.callbacks.onRadioEvent?.(res.won ? 'win' : 'finish', `${ev.name} finished P${extra.position} in ${extra.finishTimeSec.toFixed(1)}s`);
  }

  private syncPlayerVisuals(rx: number, ry: number, rz: number, rHeading: number): void {
    const r = this.playerRig;
    r.root.position.set(rx, ry, rz);
    r.root.rotation.y = rHeading;

    if (r.isBike) {
      r.bodyGroup.rotation.z = this.physics.bikeLean ?? 0;
      r.bodyGroup.rotation.x = -(this.physics.wheelieAngle ?? 0);
    } else {
      r.bodyGroup.rotation.z = this.physics.suspensionRoll;
      r.bodyGroup.rotation.x = this.physics.suspensionPitch;
    }

    for (const w of r.wheels) w.rotation.x = -this.physics.wheelSpin;
    for (const fp of r.frontWheelPivots) fp.rotation.y = this.physics.steerAngle;
    for (const mat of r.brakeLightMats) mat.emissiveIntensity = this.physics.braking ? 5.6 : 1.8;
    if (this.headlightFlashTimer > 0) {
      for (const hm of r.headlightMats) hm.emissiveIntensity = 5.5;
    } else if (this.save.settings.weather === 'day') {
      for (const hm of r.headlightMats) hm.emissiveIntensity = 0.38;
    }
    for (const fl of r.flameMeshes) {
      fl.visible = this.physics.nitrousActive || this.physics.shiftCooldown > 0.08;
      if (fl.visible) fl.scale.set(1, 0.85 + Math.random() * 0.6, 1);
    }
    r.setDamageLevel?.(this.physics.damage);

    // Tire smoke / wet spray / gravel dust + persistent skidmarks
    const surf = this.physics.surface;
    const isWet = surf === 'wet-tarmac' || surf === 'puddle';
    if (this.physics.isDrifting || this.physics.burnout) {
      const side = Math.random() > 0.5 ? 0.8 : -0.8;
      const sx = Math.cos(rHeading) * side;
      const sz = -Math.sin(rHeading) * side;
      const bx = Math.sin(rHeading) * 1.4;
      const bz = Math.cos(rHeading) * 1.4;
      const col = isWet ? 0xbae6fd : surf === 'gravel' ? 0xd6bfa2 : 0xcbd5e1;
      this.particleSys.spawn(
        rx + sx + bx,
        0.28,
        rz + sz + bz,
        (Math.random() - 0.5) * 1.9,
        1.2 + Math.random() * 1.4,
        (Math.random() - 0.5) * 1.9,
        0.68,
        0.65,
        col,
      );
      this.decalSys.emitPair(rx, rz, rHeading, this.activeSpec.geometry.trackWidth * 0.45, this.activeSpec.geometry.wheelbase * 0.42, isWet, r.isBike);
    } else if ((isWet || surf === 'gravel') && this.physics.speedKmh > 65 && Math.random() < 0.45) {
      const bx = Math.sin(rHeading) * 2.0;
      const bz = Math.cos(rHeading) * 2.0;
      this.particleSys.spawn(
        rx + bx + (Math.random() - 0.5) * 1.2,
        0.22,
        rz + bz + (Math.random() - 0.5) * 1.2,
        (Math.random() - 0.5) * 1.5,
        0.8 + Math.random() * 1.0,
        (Math.random() - 0.5) * 1.5,
        0.55,
        0.38,
        isWet ? 0xe0f2fe : 0xc8b292,
      );
    }
    if (this.physics.nitrousActive) {
      const bx = Math.sin(rHeading) * 2.3;
      const bz = Math.cos(rHeading) * 2.3;
      this.particleSys.spawn(rx + bx, 0.48, rz + bz, (Math.random() - 0.5) * 1.2, 0.4, (Math.random() - 0.5) * 1.2, 0.44, 0.25, 0x22d3ee);
    }
  }

  private syncPoliceVisuals(): void {
    const aliveIds = new Set(this.police.units.map((u) => u.id));
    for (const [id, rig] of this.policeRigs.entries()) {
      if (!aliveIds.has(id)) {
        this.scene.remove(rig.root);
        rig.dispose();
        this.policeRigs.delete(id);
      }
    }
    for (const u of this.police.units) {
      let rig = this.policeRigs.get(u.id);
      if (!rig) {
        const baseSpec = getVehicleSpec(
          u.archetype === 'phantom' ? 'valk-s1' : u.archetype === 'enforcer' ? 'ironclad-gt' : 'nord-gt9',
        );
        rig = buildVehicleMesh(baseSpec, createDefaultCustomization(baseSpec), {
          isPolice: true,
          policeArchetype: u.archetype === 'chopper' ? 'interceptor' : u.archetype,
        });
        this.applyRigLighting(rig, this.save.settings.weather);
        this.scene.add(rig.root);
        this.policeRigs.set(u.id, rig);
      }
      rig.root.position.set(u.x, 0, u.z);
      rig.root.rotation.y = u.heading;
      const disabled = (u.disabledTimer ?? 0) > 0;
      const redOn = !disabled && Math.sin(u.sirenPhase) > 0;
      if (rig.policeLightRed) rig.policeLightRed.emissiveIntensity = redOn ? 6.8 : 0.35;
      if (rig.policeLightBlue) rig.policeLightBlue.emissiveIntensity = !disabled && !redOn ? 6.8 : 0.35;
    }

    // Overhead Pursuit Chopper visual
    if (this.police.chopperActive) {
      this.chopperGroup.visible = true;
      this.chopperGroup.position.set(this.police.chopperX ?? this.physics.x, 38, this.police.chopperZ ?? this.physics.z);
      this.chopperGroup.rotation.y = this.police.chopperHeading ?? 0;
      this.chopperRotor.rotation.y += 0.45;
    } else {
      this.chopperGroup.visible = false;
    }

    // Spike strip telegraph meshes
    const activeStrips = this.police.spikeStrips ?? [];
    const stripIds = new Set(activeStrips.map((s) => s.id));
    for (const [id, mesh] of this.spikeMeshes.entries()) {
      if (!stripIds.has(id)) {
        this.scene.remove(mesh);
        this.spikeMeshes.delete(id);
      }
    }
    for (const st of activeStrips) {
      let g = this.spikeMeshes.get(st.id);
      if (!g) {
        g = new THREE.Group();
        const bar = new THREE.Mesh(
          new THREE.BoxGeometry(st.width, 0.24, 0.72),
          new THREE.MeshBasicMaterial({ color: 0xf43f5e }),
        );
        bar.position.y = 0.14;
        g.add(bar);
        this.scene.add(g);
        this.spikeMeshes.set(st.id, g);
      }
      g.position.set(st.x, 0, st.z);
      g.rotation.y = st.heading;
      g.visible = st.active;
    }
  }

  private syncAiVisuals(): void {
    for (const r of this.aiRacers) {
      const rig = this.aiRigs.get(r.id);
      if (!rig) continue;
      rig.root.position.set(r.x, 0, r.z);
      rig.root.rotation.y = r.heading + (r.driftVisualYaw ?? 0);
      for (const w of rig.wheels) w.rotation.x = -r.wheelSpin;
    }
  }

  private emitHudSnapshot(nearbyEvent: RaceEventDef | null): void {
    const dist = getDistrictAt(this.physics.x, this.physics.z);
    const blips: MinimapBlip[] = [];

    if (!this.activeEvent) {
      for (const ev of RACE_EVENTS) {
        blips.push({
          x: ev.startPos.x,
          z: ev.startPos.z,
          type: 'event',
          color: ev.type === 'extraction' ? '#f43f5e' : ev.type === 'drift' ? '#e879f9' : '#22d3ee',
        });
      }
      for (const st of REPAIR_STATIONS) {
        blips.push({ x: st.x, z: st.z, type: 'repair', color: '#10b981' });
      }
      for (const tr of SPEED_TRAPS) {
        blips.push({ x: tr.x, z: tr.z, type: 'trap', color: '#38bdf8' });
      }
    }
    if (this.police.heatLevel > 0) {
      for (const pb of this.breakerStates) {
        if (!pb.collapsed) blips.push({ x: pb.x, z: pb.z, type: 'breaker', color: '#f97316' });
      }
    }
    for (const u of this.police.units) {
      blips.push({
        x: u.x,
        z: u.z,
        type: 'police',
        color: this.police.heatLevel > 0 ? '#f43f5e' : '#38bdf8',
      });
    }
    if (this.police.chopperActive) {
      blips.push({ x: this.police.chopperX ?? 0, z: this.police.chopperZ ?? 0, type: 'chopper', color: '#fbbf24' });
    }
    for (const st of this.police.spikeStrips ?? []) {
      if (st.active) blips.push({ x: st.x, z: st.z, type: 'spike', color: '#f43f5e' });
    }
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

    let nextDist = 0;
    let position = 1;
    if (this.activeEvent && this.activeEvent.checkpoints.length > 0) {
      const cpLen = this.activeEvent.checkpoints.length;
      const cp = this.activeEvent.checkpoints[this.playerCheckpoint % cpLen];
      nextDist = Math.hypot(this.physics.x - cp.x, this.physics.z - cp.z);
      const myScore = (this.playerLap - 1) * cpLen + this.playerCheckpoint - nextDist * 0.002;
      for (const r of this.aiRacers) {
        const rcp = this.activeEvent.checkpoints[r.checkpointIndex % cpLen];
        const rDist = Math.hypot(r.x - rcp.x, r.z - rcp.z);
        const rScore = (r.lap - 1) * cpLen + r.checkpointIndex - rDist * 0.002;
        if (r.finished || rScore > myScore) position += 1;
      }
    }

    const replayState: ReplayHudState | null = this.replayActive
      ? {
          active: true,
          playing: this.replayPlaying,
          speed: this.replaySpeed,
          progress: this.replayFrames.length > 1 ? this.replayCursor / (this.replayFrames.length - 1) : 0,
          durationSec: this.replayFrames.length / 60,
          currentSec: this.replayCursor / 60,
          frameCount: this.replayFrames.length,
          cameraPreset: this.replayCameraPreset,
        }
      : null;

    this.callbacks.onHudUpdate({
      speedKmh: this.physics.speedKmh,
      rpm: this.physics.rpm,
      redlineRpm: this.activeSpec.handling.redlineRpm,
      gear: this.physics.gear,
      nitrous: this.physics.nitrous,
      nitrousActive: this.physics.nitrousActive,
      turboSpool: this.physics.turboSpool,
      damage: this.physics.damage,
      tireTemp: this.physics.tireTemp,
      driftAngleDeg: this.physics.driftAngleDeg,
      isDrifting: this.physics.isDrifting,
      driftCurrent: Math.round(this.physics.driftScoreCurrent),
      driftMultiplier: this.physics.driftMultiplier,
      driftTotal: this.physics.driftTotalScore,
      districtName: dist.name,
      districtAccent: dist.accentColor,
      playerX: this.physics.x,
      playerZ: this.physics.z,
      playerHeading: this.physics.heading,
      cameraMode: this.camSys.mode,
      fps: this.currentFps,
      heatLevel: this.police.heatLevel,
      policeState: this.police.overallState,
      policeUnitsNearby: this.police.activeUnits,
      cooldownProgress: this.police.cooldownProgress,
      bustedProgress: this.police.bustedProgress,
      escapeProbability: this.police.escapeProbability,
      rewardMultiplier: this.police.rewardMultiplier,
      pursuitCallout: this.police.lastCallout,
      pursuitBonusCash: this.police.pursuitBonusCash,
      activeEventName: this.activeEvent?.name ?? null,
      activeEventType: this.activeEvent?.type ?? null,
      countdown: this.eventCountdown,
      raceTimer: this.raceTimer,
      racePosition: position,
      raceTotal: this.aiRacers.length + 1,
      lap: this.playerLap,
      totalLaps: this.activeEvent?.laps ?? 1,
      checkpointIndex: this.playerCheckpoint,
      totalCheckpoints: this.activeEvent?.checkpoints.length ?? 0,
      distanceToNextM: Math.round(nextDist),
      nearbyEventId: nearbyEvent?.id ?? null,
      nearbyEventName: nearbyEvent?.name ?? null,
      dragState: this.dragState ? { ...this.dragState } : null,
      extractionState: this.extractionState ? { ...this.extractionState } : null,
      blips,
      checkpointPath: this.activeEvent?.checkpoints ?? [],
      speedTrapPeak: Math.round(this.racePeakSpeed),
      speedTrapTarget: this.activeEvent?.targetSpeedKmh ?? 0,
      surface: this.physics.surface,
      drafting: this.physics.drafting,
      latG: this.physics.latG,
      longG: this.physics.longG,
      slipAngleDeg: this.physics.slipAngleDeg,
      tirePuncture: (this.physics.tirePunctureTimer ?? 0) > 0,
      shiftLight: this.physics.shiftLight,
      nearMissCount: this.nearMissCount,
      activityCallout: this.activityCallout,
      radioBanner: this.radioBanner,
      chopperActive: this.police.chopperActive,
      spikeStripWarning: this.spikeWarning,
      ghostDeltaMs: this.ghostDeltaMs,
      repairFlash: this.repairFlashTimer > 0,
      outrunTargetName: this.outrunTargetName,
      replayState,
      photoMode: this.photoState.active ? { ...this.photoState } : null,
      hudDensity: this.hudDensity,
    });
  }

  public showExternalRadioBanner(text: string): void {
    this.showRadioBanner(text);
  }

  private onResize = () => {
    if (this.disposed) return;
    const width = Math.max(1, this.container.clientWidth || window.innerWidth);
    const height = Math.max(1, this.container.clientHeight || window.innerHeight);
    this.camSys.camera.aspect = width / height;
    this.camSys.camera.updateProjectionMatrix();
    this.rendererSys.resize(width, height);
  };

  private onPointerDown = (e: PointerEvent) => {
    this.audio.unlock();
    if (this.mode === 'garage') {
      this.isDraggingGarage = true;
      this.lastPointerX = e.clientX;
      this.lastPointerY = e.clientY;
    } else if (this.photoState.active) {
      this.isDraggingPhoto = true;
      this.lastPointerX = e.clientX;
      this.lastPointerY = e.clientY;
    }
  };

  private onPointerMove = (e: PointerEvent) => {
    if (this.isDraggingGarage && this.mode === 'garage') {
      const dx = e.clientX - this.lastPointerX;
      const dy = e.clientY - this.lastPointerY;
      this.lastPointerX = e.clientX;
      this.lastPointerY = e.clientY;
      this.camSys.garageYaw -= dx * 0.008;
      this.camSys.garagePitch = Math.max(0.08, Math.min(0.75, this.camSys.garagePitch + dy * 0.006));
    } else if (this.isDraggingPhoto && this.photoState.active) {
      const dx = e.clientX - this.lastPointerX;
      const dy = e.clientY - this.lastPointerY;
      this.lastPointerX = e.clientX;
      this.lastPointerY = e.clientY;
      this.camSys.photoYaw -= dx * 0.008;
      this.camSys.photoPitch = Math.max(-0.08, Math.min(0.95, this.camSys.photoPitch + dy * 0.006));
    }
  };

  private onPointerUp = () => {
    this.isDraggingGarage = false;
    this.isDraggingPhoto = false;
  };

  private onWheel = (e: WheelEvent) => {
    if (this.mode === 'garage') {
      this.camSys.garageDist = Math.max(4.4, Math.min(11.5, this.camSys.garageDist + e.deltaY * 0.004));
    } else if (this.photoState.active) {
      this.camSys.photoDist = Math.max(3.6, Math.min(18, this.camSys.photoDist + e.deltaY * 0.006));
    }
  };

  public dispose(): void {
    this.disposed = true;
    if (this.isTimeoutFrame) clearTimeout(this.frameId);
    else cancelAnimationFrame(this.frameId);

    window.removeEventListener('resize', this.onResize);
    window.removeEventListener('pointermove', this.onPointerMove);
    window.removeEventListener('pointerup', this.onPointerUp);
    this.rendererSys?.renderer.domElement.removeEventListener('pointerdown', this.onPointerDown);
    this.rendererSys?.renderer.domElement.removeEventListener('wheel', this.onWheel);

    this.input.detach();
    this.audio.dispose();
    this.clearAiRacers();
    this.clearGhostRig();
    this.trafficSys?.dispose();
    this.particleSys?.dispose();
    this.decalSys?.dispose();
    this.playerRig?.dispose();
    this.garageRig?.dispose();
    this.city?.dispose();
    clearVehicleTextureCaches();
    this.garageFloorTex?.dispose();
    this.envSys?.dispose();
    this.rendererSys?.dispose();
  }
}

export type { PhotoLut };
