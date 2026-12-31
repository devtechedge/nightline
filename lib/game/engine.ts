import * as THREE from 'three';
import {
  CameraMode,
  HudDensity,
  HudSnapshot,
  PhotoLut,
  PhotoModeState,
  RaceEventDef,
  RaceResultSnapshot,
  ReplayCameraPreset,
  SaveDataV1,
  VehicleCustomization,
  VehiclePhysicsState,
  VehicleSpec,
  WeatherMode,
} from '@/lib/game/types';
import {
  ColliderAABB,
  computeDraftFactor,
  createInitialPhysicsState,
  stepVehiclePhysics,
} from '@/lib/game/physics';
import { buildVesperCity, CityBuildResult } from '@/lib/game/cityBuilder';
import { buildAmbientAircraft, type AmbientTrafficHandle } from '@/lib/game/world/ambientTraffic';
import { DestructiblesSystem } from '@/lib/game/world/destructibles';
import { generatePoliceDispatchLine, hexToRadioColor } from '@/lib/game/police/radioScanner';
import { buildVehicleMesh, clearVehicleTextureCaches, VehicleRig } from '@/lib/game/vehicleMesh';
import { InputManager, VirtualTouchInput } from '@/lib/game/input';
import { getVehicleSpec } from '@/lib/data/vehicles';
import { computeVehicleStats, createDefaultCustomization, DEFAULT_UPGRADES } from '@/lib/data/upgrades';
import { getDistrictAt, getTunnelFactorAt, isInCoverZone, ROAD_GRID_LINES } from '@/lib/data/districts';
import { RACE_EVENTS } from '@/lib/data/events';
import { SpatialHashGrid } from '@/lib/game/spatialHash';
import { RendererSystem } from '@/lib/game/systems/RendererSystem';
import { EnvironmentSystem } from '@/lib/game/systems/EnvironmentSystem';
import { CameraSystem } from '@/lib/game/systems/CameraSystem';
import { ParticleSystem } from '@/lib/game/systems/ParticleSystem';
import { DecalSystem } from '@/lib/game/systems/DecalSystem';
import { TrafficSystem } from '@/lib/game/systems/TrafficSystem';
import { ReplayRecorder } from '@/lib/game/systems/ReplayRecorder';
import { GhostSystem } from '@/lib/game/systems/GhostSystem';
import { AudioDirector } from '@/lib/game/systems/AudioDirector';
import { DamageAndFxSystem } from '@/lib/game/systems/DamageAndFxSystem';
import { PursuitDirector } from '@/lib/game/systems/PursuitDirector';
import { WorldActivitySystem } from '@/lib/game/systems/WorldActivitySystem';
import { EventSystem } from '@/lib/game/systems/EventSystem';
import { GarageShowroom } from '@/lib/game/systems/GarageShowroom';
import { buildHudSnapshot } from '@/lib/game/systems/HudSnapshotBuilder';
import { InputRouter } from '@/lib/game/systems/InputRouter';
import { ModeController, type EngineMode } from '@/lib/game/systems/ModeController';

const CAMERA_MODES: CameraMode[] = ['chase', 'close-chase', 'hood', 'cockpit', 'bumper', 'replay'];
const FIXED_PHYSICS_DT = 1 / 120;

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
  onContextLost?: () => void;
  onContextRestored?: () => void;
  onWorldActivityBonus?: (cash: number, label: string, rep?: number) => void;
  onWorldProgress?: (kind: 'trap' | 'drift' | 'billboard' | 'ramp' | 'district', id: string) => void;
  onRadioEvent?: (reason: string, context: string) => void;
  onPhotoCapture?: (dataUrl: string) => void;
}

export class NightlineEngine {
  private readonly container: HTMLElement;
  private readonly callbacks: EngineCallbacks;
  public readonly input: InputManager;

  private rendererSys!: RendererSystem;
  private envSys!: EnvironmentSystem;
  private camSys!: CameraSystem;
  private particleSys!: ParticleSystem;
  private decalSys!: DecalSystem;
  private trafficSys!: TrafficSystem;
  private replaySys = new ReplayRecorder(1800, 60);
  private ghostSys!: GhostSystem;
  private audioDir = new AudioDirector();
  private fxSys = new DamageAndFxSystem();
  private pursuitDir!: PursuitDirector;
  private activitySys!: WorldActivitySystem;
  private eventSys!: EventSystem;
  private garageSys!: GarageShowroom;
  private inputRouter = new InputRouter();
  private modeCtrl = new ModeController();

  private scene!: THREE.Scene;
  private city!: CityBuildResult;
  private colliderGrid = new SpatialHashGrid<ColliderAABB>(48);
  private playerRig!: VehicleRig;
  private ambientAircraft!: AmbientTrafficHandle;
  private destructiblesSys!: DestructiblesSystem;

  private frameId = 0;
  private isTimeoutFrame = false;
  private lastTimeMs = 0;
  private accumulator = 0;
  private elapsedSec = 0;
  private hudTimer = 0;
  private distSaveTimer = 0;
  private lastSavedDistM = 0;
  private hitStopTimer = 0;
  private disposed = false;

  private prevX = 0;
  private prevY = 0;
  private prevZ = -78;
  private prevHeading = 0;

  private fpsAccum = 0;
  private fpsFrames = 0;
  private currentFps = 60;

  private mode: EngineMode = 'title';
  private save: SaveDataV1;
  private activeSpec: VehicleSpec;
  private activeCustom: VehicleCustomization;
  private physics: VehiclePhysicsState;

  private isDraggingGarage = false;
  private isDraggingPhoto = false;
  private lastPointerX = 0;
  private lastPointerY = 0;

  private photoState: PhotoModeState = {
    active: false,
    fov: 48,
    dofBlur: 0,
    lut: 'none',
    hideHud: false,
  };
  private nearMissCount = 0;
  private activityCallout: string | null = null;
  private activityCalloutTimer = 0;
  private radioBanner: string | null = null;
  private radioBannerTimer = 0;
  private hudDensity: HudDensity;
  private headlightFlashTimer = 0;
  private impactFlashTimer = 0;
  private lastRadioPingSec = 0;

  constructor(container: HTMLElement, initialSave: SaveDataV1, callbacks: EngineCallbacks) {
    this.container = container;
    this.save = initialSave;
    this.hudDensity = initialSave.settings.hudDensity ?? 'standard';
    this.callbacks = callbacks;
    this.input = new InputManager(initialSave.settings.keyBindings);
    this.audioDir.updateSettings(initialSave.settings);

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
        onContextLost: this.callbacks.onContextLost,
        onContextRestored: this.callbacks.onContextRestored,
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

    const maxAniso = this.rendererSys.renderer.capabilities.getMaxAnisotropy();
    this.city = buildVesperCity(maxAniso);
    this.scene.add(this.city.group);
    this.colliderGrid.clear();
    this.colliderGrid.insertMany(this.city.colliders);
    this.city.applyTimeOfDay(this.save.settings.weather);

    this.rebuildPlayerRig();
    this.garageSys = new GarageShowroom(this.scene);
    this.eventSys = new EventSystem(this.scene);
    this.ghostSys = new GhostSystem(this.scene);
    this.pursuitDir = new PursuitDirector(this.scene, this.save.settings.weather);
    this.activitySys = new WorldActivitySystem(this.scene);
    this.trafficSys = new TrafficSystem(this.scene, 26);
    this.trafficSys.applyWeather(this.save.settings.weather);
    this.particleSys = new ParticleSystem(this.scene, 340, 380);
    this.decalSys = new DecalSystem(this.scene, 640);
    this.ambientAircraft = buildAmbientAircraft(this.scene);
    this.destructiblesSys = new DestructiblesSystem(this.scene);

    if (!this.rendererSys.isSoftwareGl) {
      this.rendererSys.renderer.compile(this.scene, this.camSys.camera);
    }

    this.input.attach();
    this.inputRouter.attach();
    window.addEventListener('resize', this.onResize);
    this.rendererSys.renderer.domElement.addEventListener('pointerdown', this.onPointerDown);
    window.addEventListener('pointermove', this.onPointerMove);
    window.addEventListener('pointerup', this.onPointerUp);
    this.rendererSys.renderer.domElement.addEventListener('wheel', this.onWheel, { passive: true });

    this.lastTimeMs = performance.now();
    this.tick();
  }

  public applyWeatherMood(weather: WeatherMode): void {
    this.envSys?.setWeather(weather, true);
    this.city?.applyTimeOfDay(weather);
    this.trafficSys?.applyWeather(weather);
    this.pursuitDir?.applyWeather(weather, this.fxSys);
    this.eventSys?.applyWeather(weather, this.fxSys);
    if (this.playerRig) this.fxSys.applyRigLighting(this.playerRig, weather);
  }

  public syncSave(save: SaveDataV1, rebuildCar = false): void {
    const prevWeather = this.save?.settings.weather;
    const prevQuality = this.save?.settings.quality;
    this.save = save;
    this.hudDensity = save.settings.hudDensity ?? this.hudDensity;
    this.audioDir.updateSettings(save.settings);
    this.input.setBindings(save.settings.keyBindings);
    if (prevQuality && prevQuality !== save.settings.quality) {
      this.rendererSys.setQuality(save.settings.quality);
    }
    if (prevWeather !== save.settings.weather) {
      this.envSys.setWeather(save.settings.weather, false);
      this.city?.applyTimeOfDay(save.settings.weather);
      this.trafficSys?.applyWeather(save.settings.weather);
      this.pursuitDir?.applyWeather(save.settings.weather, this.fxSys);
      this.eventSys?.applyWeather(save.settings.weather, this.fxSys);
      if (this.playerRig) this.fxSys.applyRigLighting(this.playerRig, save.settings.weather);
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
      this.garageSys.showVehicle(this.activeSpec, this.activeCustom);
    }
  }

  public previewGarageVehicle(vehicleId: string, custom: VehicleCustomization): void {
    this.garageSys.showVehicle(getVehicleSpec(vehicleId), custom);
  }

  private rebuildPlayerRig(): void {
    if (this.playerRig) {
      this.scene.remove(this.playerRig.root);
      this.playerRig.dispose();
    }
    this.playerRig = buildVehicleMesh(this.activeSpec, this.activeCustom, {
      enableCockpit: !this.activeSpec.geometry.isBike,
    });
    this.fxSys.applyRigLighting(this.playerRig, this.save.settings.weather);
    this.playerRig.root.position.set(this.physics.x, this.physics.y, this.physics.z);
    this.playerRig.root.rotation.y = this.physics.heading;
    this.scene.add(this.playerRig.root);
  }

  public setMode(mode: EngineMode): void {
    this.mode = mode;
    if (mode !== 'driving') {
      if (this.playerRig?.setCockpitView) this.playerRig.setCockpitView(false);
      else if (this.playerRig?.cockpit) this.playerRig.cockpit.group.visible = false;
    }
    this.modeCtrl.setMode({
      mode,
      cityVisible: (v) => {
        this.city.group.visible = v;
      },
      playerRig: this.playerRig,
      garageSys: this.garageSys,
      envSys: this.envSys,
      bloomPass: this.rendererSys.bloomPass,
      camSys: this.camSys,
      physics: this.physics,
      activeSpec: this.activeSpec,
      activeCustom: this.activeCustom,
      onEnterDriving: (snapCam, resetHeading) => {
        this.audioDir.unlock();
        this.input.clear();
        if (resetHeading) {
          this.physics.heading = 0;
          this.prevHeading = 0;
          this.playerRig.root.rotation.y = 0;
        }
        if (snapCam) {
          this.camSys.snapBehind(this.physics.x, this.physics.y, this.physics.z, this.physics.heading);
        }
      },
    });
  }

  public unlockAudio(): void {
    this.audioDir.unlock();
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
    this.audioDir.setRadioEnabled(enabled);
  }

  public enterPhotoMode(): void {
    this.modeCtrl.enterPhotoMode(this.camSys, this.physics.heading);
    this.photoState = this.modeCtrl.photoState;
  }

  public exitPhotoMode(): void {
    this.modeCtrl.exitPhotoMode(this.camSys);
    this.photoState = this.modeCtrl.photoState;
  }

  public setPhotoModeParams(partial: Partial<PhotoModeState>): void {
    this.modeCtrl.setPhotoParams(this.camSys, partial);
    this.photoState = this.modeCtrl.photoState;
  }

  public capturePhotoDataUrl(): string {
    const url = this.rendererSys.captureDataUrl();
    if (url && this.callbacks.onPhotoCapture) this.callbacks.onPhotoCapture(url);
    return url;
  }

  public enterReplayMode(): void {
    this.replaySys.enter();
  }

  public exitReplayMode(): void {
    this.replaySys.exit();
  }

  public setGarageCameraPreset(preset: 'standard' | 'low' | 'detail'): void {
    this.camSys.setGarageCameraPreset(preset);
  }

  public setReplayControl(opts: {
    playing?: boolean;
    speed?: 0.25 | 0.5 | 1 | 2;
    progress?: number;
    cameraPreset?: ReplayCameraPreset;
    step?: -1 | 1;
  }): void {
    this.replaySys.setControl(opts);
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
    this.physics.x = Math.abs(nearestRoadX - this.physics.x) < 40 ? nearestRoadX : this.physics.x;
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
    this.audioDir.unlock();
    this.pursuitDir.addHeat(180);
    this.showRadioBanner('Dispatch: APB issued on modified street vehicle. Units closing in.');
  }

  public showExternalRadioBanner(text: string): void {
    this.showRadioBanner(text);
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
    this.audioDir.unlock();
    this.replaySys.exit();
    this.photoState.active = false;
    this.physics = createInitialPhysicsState(event.startPos.x, event.startPos.z, event.startHeading, this.activeSpec);
    this.prevX = event.startPos.x;
    this.prevY = 0;
    this.prevZ = event.startPos.z;
    this.prevHeading = event.startHeading;
    this.playerRig.root.position.set(event.startPos.x, 0, event.startPos.z);
    this.playerRig.root.rotation.y = event.startHeading;

    this.eventSys.start({
      event,
      weather: this.save.settings.weather,
      eventMarkers: this.city.eventMarkers,
      pursuit: this.pursuitDir,
      ghost: this.ghostSys,
      fx: this.fxSys,
    });
    this.setMode('driving');
    this.camSys.snapBehind(event.startPos.x, 0, event.startPos.z, event.startHeading);
    this.callbacks.onRadioEvent?.('race-start', `${event.name} (${event.type}) in ${event.district}`);
  }

  public abortEvent(): void {
    this.eventSys.abort(this.city.eventMarkers, this.ghostSys);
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
    const out = this.eventSys.finish({
      save: this.save,
      vehicleId: this.activeSpec.id,
      physics: this.physics,
      heatLevel: this.pursuitDir.state.heatLevel,
      eventMarkers: this.city.eventMarkers,
      ghost: this.ghostSys,
      audio: this.audioDir,
      extra,
    });
    if (!out) return;
    this.callbacks.onRaceFinished(out.event, out.result);
    this.callbacks.onRadioEvent?.(
      out.result.won ? 'win' : 'finish',
      `${out.event.name} finished P${extra.position} in ${extra.finishTimeSec.toFixed(1)}s`,
    );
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
        if (sync && gl.getSyncParameter(sync, gl.SYNC_STATUS) === gl.UNSIGNALED) {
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
    if (this.ambientAircraft && this.mode !== 'garage') {
      this.ambientAircraft.update(this.elapsedSec);
    }

    this.impactFlashTimer = Math.max(0, this.impactFlashTimer - rawDt * 2.8);

    if (this.mode === 'garage') {
      this.camSys.updateGarage(dt, this.isDraggingGarage);
      this.rendererSys.setPostFX({
        lut: 'none',
        dofBlur: 0,
        chromaticAberration: 0,
        vignette: 0.14,
        damageDesat: 0,
        impactFlash: 0,
        grainAmount: 0.008,
        timeSec: this.elapsedSec,
      });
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
      this.city.updateTrafficSignals(this.elapsedSec);
      this.trafficSys.update(dt, this.physics, false, this.city.getSignalPhase?.(this.elapsedSec));
      this.city.updatePedestrians(dt, this.elapsedSec, carX, carZ);
      this.city.updateWorldLife?.(this.elapsedSec, this.save.settings.weather, this.audioDir.getLightningFlash());
      this.envSys.update(dt, this.elapsedSec, carX, carZ, this.rendererSys.bloomPass, false);
      this.rendererSys.setPostFX({
        lut: 'none',
        dofBlur: 0,
        chromaticAberration: 0,
        vignette: 0.16,
        damageDesat: 0,
        impactFlash: 0,
        grainAmount: 0.012,
        timeSec: this.elapsedSec,
      });
      this.rendererSys.render();
      this.scheduleNextFrame();
      return;
    }

    if (this.mode === 'paused') {
      if (this.input.poll().pause) this.callbacks.onPauseRequest();
      this.audioDir.updatePaused(this.activeSpec, this.physics, this.elapsedSec);
      this.rendererSys.render();
      this.scheduleNextFrame();
      return;
    }

    if (this.photoState.active) {
      if (this.input.poll().photoMode) this.exitPhotoMode();
      this.camSys.updatePhotoMode(this.physics.x, this.physics.y, this.physics.z);
      this.rendererSys.setPostFX({
        lut: this.photoState.lut,
        dofBlur: this.photoState.dofBlur,
        chromaticAberration: 0.001,
        vignette: 0.2,
        damageDesat: 0,
        impactFlash: 0,
        grainAmount: this.photoState.lut === 'mono' || this.photoState.lut === 'cinema' ? 0.022 : 0.01,
        timeSec: this.elapsedSec,
      });
      this.rendererSys.render();
      this.hudTimer += dt;
      if (this.hudTimer >= 0.1) {
        this.hudTimer = 0;
        this.emitHudSnapshot(null);
      }
      this.scheduleNextFrame();
      return;
    }

    if (this.replaySys.active) {
      this.modeCtrl.applyReplayFrame(dt, this.elapsedSec, this.replaySys, this.playerRig, this.camSys, this.physics);
      this.rendererSys.render();
      this.hudTimer += dt;
      if (this.hudTimer >= 0.08) {
        this.hudTimer = 0;
        this.emitHudSnapshot(null);
      }
      this.scheduleNextFrame();
      return;
    }

    const simDt = this.hitStopTimer > 0 ? dt * 0.25 : dt;
    if (this.hitStopTimer > 0) this.hitStopTimer = Math.max(0, this.hitStopTimer - dt);

    const input = this.input.poll();
    this.inputRouter.dispatch(input, {
      onPause: () => this.callbacks.onPauseRequest(),
      onCameraCycle: () => this.cycleCamera(),
      onReset: () => this.resetPlayerVehicle(),
      onMuteToggle: () => this.callbacks.onMuteToggle(),
      onPhotoMode: () => this.enterPhotoMode(),
      onFlashLights: () => {
        this.headlightFlashTimer = 0.28;
      },
      onRadioToggle: () => {
        const nextRadio = !(this.save.settings.radioEnabled ?? true);
        this.audioDir.setRadioEnabled(nextRadio);
        this.showRadioBanner(nextRadio ? 'Synthwave Radio: ON' : 'Synthwave Radio: MUTED');
      },
    });

    if (this.activityCalloutTimer > 0 && (this.activityCalloutTimer -= dt) <= 0) this.activityCallout = null;
    if (this.radioBannerTimer > 0 && (this.radioBannerTimer -= dt) <= 0) this.radioBanner = null;
    if (this.headlightFlashTimer > 0) this.headlightFlashTimer -= dt;
    this.activitySys.tickTimers(dt);

    let nearbyEvent: RaceEventDef | null = null;
    if (!this.eventSys.activeEvent) {
      for (const ev of RACE_EVENTS) {
        if (Math.hypot(this.physics.x - ev.startPos.x, this.physics.z - ev.startPos.z) < 16) {
          nearbyEvent = ev;
          break;
        }
      }
      if (nearbyEvent && input.interact) this.callbacks.onNearbyEventInteract(nearbyEvent.id);
    }

    const leadPositions = [
      ...this.eventSys.aiRacers.map((r) => ({ x: r.x, z: r.z })),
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
    const stats = computeVehicleStats(this.activeSpec, owned ? owned.upgrades : DEFAULT_UPGRADES, owned?.tuning);

    this.accumulator = Math.min(0.15, this.accumulator + simDt);
    const lockCar = this.eventSys.isCarLocked();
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
        assistPreset: this.save.settings.assistPreset ?? 'street',
        tuning: owned?.tuning,
        colliderGrid: this.colliderGrid,
        disableMovement: lockCar,
        draftFactor,
      });
      if (stepRes.collided && stepRes.impactSpeed > 4.5) {
        this.camSys.addTrauma(Math.min(0.6, stepRes.impactSpeed / 30));
        this.audioDir.playCollision(stepRes.impactSpeed, 'concrete');
        this.input.triggerRumble(0.35, Math.min(1, stepRes.impactSpeed / 26), 130);
        if (!this.eventSys.activeEvent) this.pursuitDir.addHeat(10);
        this.fxSys.emitCollisionFx(this.particleSys, this.physics.x, this.physics.z, stepRes.impactSpeed);
      }
      if (stepRes.landed && this.physics.lastLandingImpact > 0.35) {
        this.camSys.addTrauma(this.physics.lastLandingImpact * 0.45);
        this.input.triggerRumble(0.25, 0.55, 110);
        this.audioDir.playCollision(this.physics.lastLandingImpact * 14, 'concrete');
      }
      if (stepRes.gearChanged) this.audioDir.playShiftPop();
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

    this.activitySys.update({
      dt: simDt,
      physics: this.physics,
      inEvent: Boolean(this.eventSys.activeEvent),
      honkOrFlash: Boolean(input.horn || input.flashLights),
      pursuit: this.pursuitDir,
      particles: this.particleSys,
      cam: this.camSys,
      audio: this.audioDir,
      traffic: this.trafficSys,
      input: this.input,
      cb: {
        onCallout: (msg) => this.showActivityCallout(msg),
        onBonus: this.callbacks.onWorldActivityBonus,
        onWorldProgress: this.callbacks.onWorldProgress,
        onNearbyEventInteract: this.callbacks.onNearbyEventInteract,
        onHitStop: (dur) => {
          this.hitStopTimer = dur;
        },
      },
    });

    this.eventSys.step({
      simDt,
      throttle: input.throttle,
      physics: this.physics,
      redlineRpm: this.activeSpec.handling.redlineRpm,
      idleRpm: this.activeSpec.handling.idleRpm,
      difficulty: this.save.settings.difficulty,
      rubberBanding: this.save.settings.rubberBanding ?? true,
      colliderGrid: this.colliderGrid,
      pursuit: this.pursuitDir,
      traffic: this.trafficSys,
      ghost: this.ghostSys,
      audio: this.audioDir,
      cam: this.camSys,
      onFinish: (extra) => this.finishCurrentEvent(extra),
    });

    const distInfo = getDistrictAt(this.physics.x, this.physics.z);
    const inCover = Boolean(isInCoverZone(this.physics.x, this.physics.z));
    const ev = this.eventSys.activeEvent;
    const polRes = this.pursuitDir.step(
      this.physics,
      simDt,
      this.save.settings.difficulty,
      Boolean(ev && ev.type !== 'interception' && ev.type !== 'extraction'),
      inCover,
      this.city.colliders,
      this.activitySys.getCollapsedBreakerZones(),
    );
    if (polRes.roadblockSmashed && polRes.roadblockBonusCash) {
      this.camSys.addTrauma(0.45);
      this.hitStopTimer = 0.09;
      this.impactFlashTimer = 0.85;
      this.particleSys.emitDebrisBurst(this.physics.x, 1.2, this.physics.z, 18, 0xf97316);
      this.particleSys.emitSparks(this.physics.x, 0.8, this.physics.z, 12, 0xfbbf24);
      this.audioDir.playCollision(20, 'wood');
      this.showActivityCallout(`ROADBLOCK BREACHED! +$${polRes.roadblockBonusCash.toLocaleString()}`);
      this.callbacks.onWorldActivityBonus?.(polRes.roadblockBonusCash, 'Roadblock Breach');
    }
    if (polRes.spikeHit) {
      this.camSys.addTrauma(0.45);
      this.impactFlashTimer = 0.65;
      this.input.triggerRumble(0.8, 0.9, 260);
      this.particleSys.emitSparks(this.physics.x, 0.3, this.physics.z, 12, 0xf43f5e);
      this.showActivityCallout('SPIKE STRIP HIT! Tires puncturing');
    }
    if (polRes.rammed) {
      this.camSys.addTrauma(0.35);
      this.impactFlashTimer = Math.max(this.impactFlashTimer, Math.min(0.9, polRes.ramImpact / 28));
      this.audioDir.playCollision(polRes.ramImpact);
      this.input.triggerRumble(0.5, 0.85, 160);
    }
    if (polRes.escaped) {
      this.audioDir.playResultCue(true);
      this.callbacks.onPursuitEscaped(polRes.escapeBonusCash);
      this.callbacks.onRadioEvent?.('escaped', `Escaped pursuit with $${polRes.escapeBonusCash} bonus`);
    }
    if (polRes.busted) {
      this.audioDir.playResultCue(false);
      if (this.eventSys.activeEvent) {
        this.finishCurrentEvent({
          position: this.eventSys.aiRacers.length + 1,
          finishTimeSec: this.eventSys.raceTimer,
          busted: true,
        });
      } else {
        const penalty = Math.min(this.save.cash, Math.max(1000, Math.round(this.save.cash * 0.1)));
        this.callbacks.onFreeRoamBusted(penalty);
      }
    }

    const yieldTraffic = Boolean(input.horn || this.pursuitDir.state.heatLevel >= 1);
    const trRes = this.trafficSys.update(
      simDt,
      this.physics,
      true,
      this.city.getSignalPhase?.(this.elapsedSec),
      yieldTraffic,
    );
    if (trRes.collided) {
      this.camSys.addTrauma(0.25);
      this.impactFlashTimer = Math.max(this.impactFlashTimer, Math.min(0.75, trRes.impactSpeed / 30));
      this.audioDir.playCollision(trRes.impactSpeed, 'metal');
      this.input.triggerRumble(0.35, 0.65, 120);
      this.particleSys.emitSparks(this.physics.x, 0.65, this.physics.z, 6, 0xf59e0b);
      if (!this.eventSys.activeEvent) this.pursuitDir.addHeat(14);
    }
    if (trRes.nearMiss) {
      this.nearMissCount += 1;
      this.physics.nitrous = Math.min(1, this.physics.nitrous + 0.08);
      this.showActivityCallout('NEAR MISS! +$150 (+NOS)');
      this.callbacks.onWorldActivityBonus?.(150, 'Near Miss');
    }
    this.destructiblesSys?.update(simDt, this.physics, this.particleSys, (kind, bounty) => {
      if (!this.eventSys.activeEvent) this.pursuitDir.addHeat(kind === 'hydrant' ? 8 : 3);
      if (kind === 'hydrant') {
        this.audioDir.playCollision(14, 'metal');
        this.showActivityCallout(`HYDRANT SMASH! +$${bounty} Property Damage`);
      }
      this.callbacks.onWorldActivityBonus?.(bounty, 'Property Damage');
    });

    this.replaySys.record(simDt, {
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

    this.fxSys.syncPlayerRig({
      rig: this.playerRig,
      spec: this.activeSpec,
      physics: this.physics,
      renderX,
      renderY,
      renderZ,
      renderHeading,
      weather: this.save.settings.weather,
      headlightFlashActive: this.headlightFlashTimer > 0,
      particles: this.particleSys,
      decals: this.decalSys,
      elapsedSec: this.elapsedSec,
    });
    this.pursuitDir.syncVisuals(this.physics.x, this.physics.z, this.fxSys, this.elapsedSec);
    this.eventSys.syncAiVisuals();
    const isRainingNow =
      this.save.settings.weather === 'light-rain' || this.save.settings.weather === 'heavy-rain';
    this.city.updatePedestrians(simDt, this.elapsedSec, renderX, renderZ, isRainingNow, this.physics.speedKmh);
    this.city.updateTrafficSignals(this.elapsedSec);
    this.city.updateWorldLife?.(
      this.elapsedSec,
      this.save.settings.weather,
      this.audioDir.getLightningFlash(),
      this.envSys.sunsetFactor,
      this.envSys.stormFactor,
    );
    this.particleSys.update(simDt, this.camSys.camera.quaternion, renderX, renderZ, this.save.settings.weather, true);
    this.camSys.updateDriving(
      dt,
      this.elapsedSec,
      this.physics,
      this.save.settings.cameraShakeScale,
      undefined,
      this.colliderGrid.query(this.physics.x, this.physics.z, 22),
      this.inputRouter.isLookBackHeld(),
    );
    const tunnelTarget = getTunnelFactorAt(this.physics.x, this.physics.z);
    this.envSys.setTunnelFactor(tunnelTarget, dt);
    this.envSys.update(
      dt,
      this.elapsedSec,
      renderX,
      renderZ,
      this.rendererSys.bloomPass,
      Boolean(this.save.settings.dynamicTimeCycle),
    );
    if (!this.rendererSys.isSoftwareGl && this.save.settings.quality === 'high') {
      const distObj = getDistrictAt(this.physics.x, this.physics.z);
      this.envSys.updateLocalProbe(
        renderX,
        renderY,
        renderZ,
        `${distObj.id}-${this.save.settings.weather}-${tunnelTarget > 0.5 ? 'tun' : 'open'}`,
        this.playerRig.root,
      );
    }

    for (const mg of this.city.eventMarkers.values()) mg.rotation.y += simDt * 0.8;
    const beaconOn = Math.sin(this.elapsedSec * 3.2) > 0.25;
    for (const b of this.city.beaconLights) b.visible = beaconOn;

    this.audioDir.updateDriving({
      dt,
      simDt,
      elapsedSec: this.elapsedSec,
      throttle: input.throttle,
      horn: Boolean(input.horn),
      spec: this.activeSpec,
      physics: this.physics,
      police: this.pursuitDir.state,
      weather: this.save.settings.weather,
      particles: this.particleSys,
      turboTier: owned?.upgrades.turbo ?? 0,
      gearboxTier: owned?.upgrades.gearbox ?? 0,
      inCover,
      inCockpit: this.camSys.mode === 'cockpit' && !this.photoState.active,
    });

    if (
      this.elapsedSec - this.lastRadioPingSec > 28 &&
      this.pursuitDir.state.heatLevel >= 1 &&
      !this.radioBanner
    ) {
      this.lastRadioPingSec = this.elapsedSec;
      const line = generatePoliceDispatchLine({
        heatLevel: this.pursuitDir.state.heatLevel,
        districtName: distInfo.name,
        speedKmh: this.physics.speedKmh,
        inTunnel: tunnelTarget > 0.5,
        chopperActive: this.pursuitDir.state.chopperActive,
        vehicleColorName: hexToRadioColor(this.activeCustom.paintColor),
        tickSeed: Math.floor(this.elapsedSec),
      });
      this.showRadioBanner(line);
      if (this.save.settings.aiRadioEnabled && this.pursuitDir.state.heatLevel >= 2) {
        this.callbacks.onRadioEvent?.('pursuit', line);
      }
    }

    this.distSaveTimer += dt;
    if (this.distSaveTimer >= 3.0) {
      const deltaM = this.physics.distanceTraveledM - this.lastSavedDistM;
      if (deltaM > 15) {
        this.lastSavedDistM = this.physics.distanceTraveledM;
        this.callbacks.onDistanceTick(deltaM / 1000, this.eventSys.racePeakSpeed);
      }
      this.distSaveTimer = 0;
    }

    this.hudTimer += dt;
    if (this.hudTimer >= 0.08) {
      this.hudTimer = 0;
      this.emitHudSnapshot(nearbyEvent);
    }

    const inCockpit = this.camSys.mode === 'cockpit' && !this.photoState.active;
    if (this.playerRig.setCockpitView) {
      this.playerRig.setCockpitView(inCockpit);
    } else if (this.playerRig.cockpit) {
      this.playerRig.cockpit.group.visible = inCockpit;
    }
    const speedNorm = Math.max(0, Math.min(1, (this.physics.speedKmh - 230) / 140));
    const caAmount = (this.physics.nitrousActive ? 0.0045 : 0) + speedNorm * 0.0028;
    const bustedDesat = Math.min(1, Math.max(0, this.pursuitDir.state.bustedProgress)) * 0.9;
    const damageDesat = Math.max(bustedDesat, Math.max(0, (this.physics.damage - 0.55) / 0.45) * 0.45);
    const isRaining = this.save.settings.weather === 'light-rain' || this.save.settings.weather === 'heavy-rain';
    const isNightish = this.save.settings.weather !== 'day';
    const motionBlur = Math.max(0, Math.min(1, (this.physics.speedKmh - 135) / 210)) * (this.physics.nitrousActive ? 1.0 : 0.72);
    const rainDrops = isRaining && (inCockpit || this.camSys.mode === 'hood')
      ? this.save.settings.weather === 'heavy-rain'
        ? 0.92
        : 0.55
      : 0;
    this.rendererSys.setPostFX({
      lut: 'none',
      dofBlur: 0,
      chromaticAberration: caAmount,
      vignette: this.physics.nitrousActive ? 0.28 : 0.14 + speedNorm * 0.08,
      damageDesat,
      impactFlash: this.impactFlashTimer,
      grainAmount: 0.014,
      motionBlur,
      anamorphic: isNightish ? 0.28 : 0.06,
      wetSheen: isRaining ? (this.save.settings.weather === 'heavy-rain' ? 0.95 : 0.65) : 0,
      rainDrops,
      wiperAngle: isRaining ? this.elapsedSec * 4.2 : 0,
      timeSec: this.elapsedSec,
    });
    this.rendererSys.render();
    this.scheduleNextFrame();
  };

  private emitHudSnapshot(nearbyEvent: RaceEventDef | null): void {
    this.callbacks.onHudUpdate(
      buildHudSnapshot({
        physics: this.physics,
        activeSpec: this.activeSpec,
        cameraMode: this.camSys.mode,
        fps: this.currentFps,
        nearbyEvent,
        nearMissCount: this.nearMissCount,
        activityCallout: this.activityCallout,
        radioBanner: this.radioBanner,
        photoState: this.photoState,
        hudDensity: this.hudDensity,
        activitySys: this.activitySys,
        pursuitDir: this.pursuitDir,
        eventSys: this.eventSys,
        ghostSys: this.ghostSys,
        replaySys: this.replaySys,
      }),
    );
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
    this.audioDir.unlock();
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
    this.inputRouter.detach();
    this.audioDir.dispose();
    this.eventSys?.dispose();
    this.ghostSys?.clear();
    this.pursuitDir?.dispose();
    this.activitySys?.dispose();
    this.garageSys?.dispose();
    this.trafficSys?.dispose();
    this.particleSys?.dispose();
    this.decalSys?.dispose();
    this.playerRig?.dispose();
    this.ambientAircraft?.dispose();
    this.destructiblesSys?.dispose();
    this.city?.dispose();
    clearVehicleTextureCaches();
    this.envSys?.dispose();
    this.rendererSys?.dispose();
  }
}

export type { PhotoLut };
