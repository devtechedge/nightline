import * as THREE from 'three';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
import {
  CameraMode,
  DragState,
  ExtractionState,
  GameSettings,
  HudSnapshot,
  MinimapBlip,
  PoliceSystemState,
  RaceEventDef,
  RaceResultSnapshot,
  SaveDataV1,
  VehicleCustomization,
  VehiclePhysicsState,
  VehicleSpec,
  WeatherMode,
} from '@/lib/game/types';
import {
  bankPendingDriftScore,
  createInitialDragState,
  createInitialPhysicsState,
  stepDragRace,
  stepVehiclePhysics,
} from '@/lib/game/physics';
import {
  addHeat,
  createInitialPoliceSystem,
  stepPoliceSystem,
} from '@/lib/game/police';
import { AiRacerState, createAiRacer, stepAiRacer } from '@/lib/game/ai';
import { buildVesperCity, CityBuildResult } from '@/lib/game/cityBuilder';
import { buildVehicleMesh, VehicleRig } from '@/lib/game/vehicleMesh';
import { createGarageFloorTexture, createSmokePuffTexture } from '@/lib/game/textures';
import { InputManager, VirtualTouchInput } from '@/lib/game/input';
import { AudioEngine } from '@/lib/game/audio';
import { getVehicleSpec, VEHICLES } from '@/lib/data/vehicles';
import { computeVehicleStats, createDefaultCustomization } from '@/lib/data/upgrades';
import { getDistrictAt, ROAD_GRID_LINES, WORLD_HALF_SIZE } from '@/lib/data/districts';
import { RACE_EVENTS, RIVAL_MAP } from '@/lib/data/events';
import { evaluateRaceResult } from '@/lib/game/progression';

const CAMERA_MODES: CameraMode[] = ['chase', 'close-chase', 'hood', 'cockpit', 'bumper', 'replay'];

// Scratch math objects outside render loop to eliminate GC churn
const _v1 = new THREE.Vector3();
const _v2 = new THREE.Vector3();
const _dummy = new THREE.Object3D();
const _color = new THREE.Color();

interface ParticleSlot {
  active: boolean;
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  vz: number;
  life: number;
  maxLife: number;
  size: number;
  colorHex: number;
}

interface TrafficCar {
  rig: VehicleRig;
  axis: 'x' | 'z';
  laneCoord: number;
  pos: number;
  dir: 1 | -1;
  speed: number;
}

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
}

type EngineMode = 'title' | 'driving' | 'garage' | 'paused';

export class NightlineEngine {
  private container: HTMLElement;
  private callbacks: EngineCallbacks;
  private renderer!: THREE.WebGLRenderer;
  private composer!: EffectComposer;
  private bloomPass!: UnrealBloomPass;
  private scene!: THREE.Scene;
  private camera!: THREE.PerspectiveCamera;
  private keyLight!: THREE.DirectionalLight;
  private hemiLight!: THREE.HemisphereLight;
  private rimLight!: THREE.DirectionalLight;
  private city!: CityBuildResult;
  private garageGroup!: THREE.Group;
  private garageCarAnchor!: THREE.Group;
  private garageFloorTex: THREE.CanvasTexture | null = null;
  private smokeTex: THREE.CanvasTexture | null = null;
  private dayEnvTex: THREE.WebGLRenderTarget | null = null;
  private sunsetEnvTex: THREE.WebGLRenderTarget | null = null;
  private nightEnvTex: THREE.WebGLRenderTarget | null = null;
  private playerRig!: VehicleRig;
  private garageRig: VehicleRig | null = null;

  private policeRigs = new Map<string, VehicleRig>();
  private aiRigs = new Map<string, VehicleRig>();
  private aiRacers: AiRacerState[] = [];
  private trafficCars: TrafficCar[] = [];

  private checkpointGate!: THREE.Group;
  private nextCheckpointGate!: THREE.Group;
  private racingLineMesh!: THREE.InstancedMesh;
  private cornerChevronGroup!: THREE.Group;
  private lockupBeacon!: THREE.Group;
  private extractBeacon!: THREE.Group;

  // Particle pool (InstancedMesh)
  private particleMesh!: THREE.InstancedMesh;
  private particles: ParticleSlot[] = [];
  private particleCursor = 0;

  // Rain streaks (InstancedMesh)
  private rainMesh!: THREE.InstancedMesh;
  private rainDrops: { x: number; y: number; z: number; s: number }[] = [];

  public input: InputManager;
  private audio = new AudioEngine();
  private isSoftwareGl = false;

  private frameId = 0;
  private isTimeoutFrame = false;
  private lastTimeMs = 0;
  private accumulator = 0;
  private elapsedSec = 0;
  private hudTimer = 0;
  private distSaveTimer = 0;
  private lastSavedDistM = 0;
  private disposed = false;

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
  private cameraMode: CameraMode = 'chase';
  private camPos = new THREE.Vector3(0, 6, 12);
  private camLook = new THREE.Vector3(0, 1.5, -10);
  private trauma = 0;

  // Garage orbit
  private garageYaw = 2.45;
  private garagePitch = 0.24;
  private garageDist = 8.4;
  private isDraggingGarage = false;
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

  constructor(container: HTMLElement, initialSave: SaveDataV1, callbacks: EngineCallbacks) {
    this.container = container;
    this.save = initialSave;
    this.callbacks = callbacks;
    this.input = new InputManager(initialSave.settings.keyBindings);
    this.audio.updateSettings(initialSave.settings);

    const owned = initialSave.ownedVehicles[initialSave.selectedVehicleId];
    this.activeSpec = getVehicleSpec(initialSave.selectedVehicleId);
    this.activeCustom = owned ? owned.customization : createDefaultCustomization(this.activeSpec);
    this.physics = createInitialPhysicsState(0, -78, 0, this.activeSpec);

    this.initScene();
  }

  private detectSoftwareGl(): boolean {
    try {
      const probe = document.createElement('canvas');
      const gl = probe.getContext('webgl2') || probe.getContext('webgl');
      if (!gl) return true;
      const ext = gl.getExtension('WEBGL_debug_renderer_info');
      const gpu = String(gl.getParameter(ext ? ext.UNMASKED_RENDERER_WEBGL : gl.RENDERER));
      gl.getExtension('WEBGL_lose_context')?.loseContext();
      return /SwiftShader|llvmpipe|softpipe|Software|Basic Render/i.test(gpu);
    } catch {
      return true;
    }
  }

  private initScene(): void {
    try {
      this.isSoftwareGl = this.detectSoftwareGl();
      this.renderer = new THREE.WebGLRenderer({
        antialias: !this.isSoftwareGl,
        powerPreference: 'high-performance',
      });
    } catch {
      this.callbacks.onWebglError('WebGL2 is unavailable on this browser. Please enable hardware acceleration.');
      return;
    }

    const width = Math.max(1, this.container.clientWidth || window.innerWidth);
    const height = Math.max(1, this.container.clientHeight || window.innerHeight);

    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.15;
    this.renderer.setSize(width, height);
    this.renderer.setPixelRatio(
      this.isSoftwareGl
        ? 1
        : Math.min(window.devicePixelRatio || 1, this.save.settings.quality === 'high' ? 2 : 1.5),
    );
    this.renderer.shadowMap.enabled = !this.isSoftwareGl && this.save.settings.quality !== 'performance';
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;

    this.container.innerHTML = '';
    this.container.appendChild(this.renderer.domElement);

    this.renderer.domElement.addEventListener('webglcontextlost', (e) => {
      e.preventDefault();
      this.callbacks.onWebglError('WebGL graphics context lost. Reloading usually restores rendering.');
    });

    this.scene = new THREE.Scene();
    this.camera = new THREE.PerspectiveCamera(60, width / height, 0.25, 2200);

    // Bake distinct Day / Sunset / Night PMREM environment reflection cubemaps
    // so car clearcoat, glass, chrome rims, and skyscrapers reflect real sky/horizon light!
    const pmrem = new THREE.PMREMGenerator(this.renderer);
    pmrem.compileEquirectangularShader();

    // 1. Sunny Daylight Environment Map (cerulean zenith, solar disc, cumulus bands, sunlit concrete bounce)
    const dayEnv = new THREE.Scene();
    dayEnv.background = new THREE.Color(0x88c0f0);
    const daySkyDome = new THREE.Mesh(
      new THREE.SphereGeometry(24, 24, 16),
      new THREE.ShaderMaterial({
        side: THREE.BackSide,
        vertexShader: `varying vec3 vD; void main() { vD = normalize(position); gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
        fragmentShader: `
          varying vec3 vD;
          void main() {
            vec3 d = normalize(vD);
            vec3 col;
            if (d.y >= 0.0) {
              vec3 horizon = vec3(0.89, 0.94, 0.98);
              vec3 mid = vec3(0.45, 0.72, 0.96);
              vec3 top = vec3(0.16, 0.44, 0.84);
              col = mix(horizon, mid, smoothstep(0.0, 0.25, d.y));
              col = mix(col, top, smoothstep(0.22, 0.85, d.y));
              float sun = max(0.0, dot(d, normalize(vec3(0.46, 0.56, -0.68))));
              col += vec3(1.0, 0.97, 0.88) * (pow(sun, 16.0) * 0.45 + smoothstep(0.992, 0.998, sun) * 1.4);
            } else {
              // Warm sunlit concrete/asphalt ground bounce with subtle horizon falloff
              col = mix(vec3(0.62, 0.66, 0.71), vec3(0.32, 0.35, 0.4), clamp(-d.y * 1.8, 0.0, 1.0));
            }
            gl_FragColor = vec4(col, 1.0);
          }
        `,
      }),
    );
    dayEnv.add(daySkyDome);
    // Sunlit building reflection bands along equator for crisp realistic horizontal reflections on car flanks
    for (let i = 0; i < 6; i++) {
      const a = (i / 6) * Math.PI * 2;
      const bPanel = new THREE.Mesh(
        new THREE.PlaneGeometry(8, 3.6),
        new THREE.MeshBasicMaterial({ color: i % 2 === 0 ? 0xc8d8e8 : 0xdfe6ee, side: THREE.DoubleSide }),
      );
      bPanel.position.set(Math.sin(a) * 16, 1.8, Math.cos(a) * 16);
      bPanel.lookAt(0, 1.8, 0);
      dayEnv.add(bPanel);
    }
    this.dayEnvTex = pmrem.fromScene(dayEnv, 0.02);

    // 2. Golden Sunset Environment Map
    const sunsetEnv = new THREE.Scene();
    sunsetEnv.background = new THREE.Color(0xc97b63);
    const sunsetDome = new THREE.Mesh(
      new THREE.SphereGeometry(24, 24, 16),
      new THREE.ShaderMaterial({
        side: THREE.BackSide,
        vertexShader: `varying vec3 vD; void main() { vD = normalize(position); gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
        fragmentShader: `
          varying vec3 vD;
          void main() {
            vec3 d = normalize(vD);
            vec3 col;
            if (d.y >= 0.0) {
              col = mix(vec3(0.98, 0.68, 0.42), vec3(0.62, 0.32, 0.46), smoothstep(0.0, 0.32, d.y));
              col = mix(col, vec3(0.16, 0.19, 0.42), smoothstep(0.28, 0.85, d.y));
              float sun = max(0.0, dot(d, normalize(vec3(-0.55, 0.16, -0.82))));
              col += vec3(1.0, 0.8, 0.5) * (pow(sun, 12.0) * 0.6 + smoothstep(0.99, 0.998, sun) * 1.3);
            } else {
              col = mix(vec3(0.32, 0.25, 0.3), vec3(0.14, 0.13, 0.18), clamp(-d.y * 1.8, 0.0, 1.0));
            }
            gl_FragColor = vec4(col, 1.0);
          }
        `,
      }),
    );
    sunsetEnv.add(sunsetDome);
    this.sunsetEnvTex = pmrem.fromScene(sunsetEnv, 0.03);

    // 3. Neutral Midnight / Studio Showroom Environment Map
    const envScene = new THREE.Scene();
    envScene.background = new THREE.Color(0x090b10);
    const envStripGeo = new THREE.PlaneGeometry(18, 2.0);
    for (const z of [-12, -4, 4, 12]) {
      const m = new THREE.Mesh(
        envStripGeo,
        new THREE.MeshBasicMaterial({ color: z < 0 ? 0xe2e8f0 : 0xfde68a, side: THREE.DoubleSide }),
      );
      m.position.set(0, 10, z);
      m.rotation.x = Math.PI / 2;
      envScene.add(m);
    }
    const sideLeft = new THREE.Mesh(
      new THREE.PlaneGeometry(24, 2.2),
      new THREE.MeshBasicMaterial({ color: 0x134e4a, side: THREE.DoubleSide }),
    );
    sideLeft.position.set(-14, 2.0, 0);
    sideLeft.rotation.y = Math.PI / 2;
    envScene.add(sideLeft);
    const sideRight = new THREE.Mesh(
      new THREE.PlaneGeometry(24, 2.2),
      new THREE.MeshBasicMaterial({ color: 0x4c1d45, side: THREE.DoubleSide }),
    );
    sideRight.position.set(14, 2.0, 0);
    sideRight.rotation.y = -Math.PI / 2;
    envScene.add(sideRight);
    const horizon = new THREE.Mesh(
      new THREE.CylinderGeometry(18, 18, 4, 24, 1, true),
      new THREE.MeshBasicMaterial({ color: 0x1a2230, side: THREE.BackSide }),
    );
    horizon.position.y = 0;
    envScene.add(horizon);
    this.nightEnvTex = pmrem.fromScene(envScene, 0.04);

    this.scene.environment = this.dayEnvTex.texture;
    this.scene.environmentIntensity = 0.92;
    pmrem.dispose();

    // Selective HDR Bloom pipeline for headlights, LED tailbars, streetlamps & neon signage
    this.composer = new EffectComposer(this.renderer);
    this.composer.addPass(new RenderPass(this.scene, this.camera));
    const bloomRes = new THREE.Vector2(
      Math.max(1, Math.floor(width / (this.isSoftwareGl ? 2 : 1))),
      Math.max(1, Math.floor(height / (this.isSoftwareGl ? 2 : 1))),
    );
    this.bloomPass = new UnrealBloomPass(bloomRes, 0.04, 0.36, 1.05);
    this.composer.addPass(this.bloomPass);
    this.composer.addPass(new OutputPass());

    // Warm/Cool 3-point lighting rig (tuned for directional sunlight & natural shadows)
    this.hemiLight = new THREE.HemisphereLight(0xcbe8ff, 0x6b7280, 1.15);
    this.scene.add(this.hemiLight);

    this.keyLight = new THREE.DirectionalLight(0xfff5e0, 2.65);
    this.keyLight.position.set(140, 165, 105);
    if (this.renderer.shadowMap.enabled) {
      this.keyLight.castShadow = true;
      this.keyLight.shadow.mapSize.set(1024, 1024);
      const d = 75;
      this.keyLight.shadow.camera.left = -d;
      this.keyLight.shadow.camera.right = d;
      this.keyLight.shadow.camera.top = d;
      this.keyLight.shadow.camera.bottom = -d;
      this.keyLight.shadow.bias = -0.0005;
      this.keyLight.shadow.normalBias = 0.02;
    }
    this.scene.add(this.keyLight);

    this.rimLight = new THREE.DirectionalLight(0x64748b, 0.28);
    this.rimLight.position.set(-140, 120, -160);
    this.scene.add(this.rimLight);

    this.applyWeatherMood(this.save.settings.weather);

    // Build interconnected Vesper City
    const maxAniso = this.renderer.capabilities.getMaxAnisotropy();
    this.city = buildVesperCity(maxAniso);
    this.scene.add(this.city.group);

    // Build player car
    this.rebuildPlayerRig();

    // Build showroom garage hidden far away / toggled via group visibility
    this.buildGarageShowroom();

    // Build dynamic event markers
    this.buildEventGates();

    // Build ambient traffic
    this.buildTraffic();
    this.applyWeatherMood(this.save.settings.weather);

    // Build pooled soft-billboard particle system (tire smoke puffs, sparks, nitrous)
    const pCount = 220;
    this.smokeTex = createSmokePuffTexture();
    const pGeo = new THREE.PlaneGeometry(1, 1);
    const pMat = new THREE.MeshBasicMaterial({
      color: 0xffffff,
      map: this.smokeTex,
      transparent: true,
      opacity: 0.48,
      depthWrite: false,
    });
    this.particleMesh = new THREE.InstancedMesh(pGeo, pMat, pCount);
    this.particleMesh.frustumCulled = false;
    this.particles = Array.from({ length: pCount }, () => ({
      active: false,
      x: 0,
      y: -999,
      z: 0,
      vx: 0,
      vy: 0,
      vz: 0,
      life: 0,
      maxLife: 1,
      size: 0.1,
      colorHex: 0xffffff,
    }));
    this.scene.add(this.particleMesh);

    // Build rain streaks
    const rCount = 320;
    const rGeo = new THREE.BoxGeometry(0.05, 1.85, 0.05);
    const rMat = new THREE.MeshBasicMaterial({ color: 0xbae6fd, transparent: true, opacity: 0.42, depthWrite: false });
    this.rainMesh = new THREE.InstancedMesh(rGeo, rMat, rCount);
    this.rainMesh.frustumCulled = false;
    this.rainDrops = Array.from({ length: rCount }, () => ({
      x: (Math.random() - 0.5) * 90,
      y: Math.random() * 34,
      z: (Math.random() - 0.5) * 90,
      s: 28 + Math.random() * 14,
    }));
    this.scene.add(this.rainMesh);

    // Pre-warm shaders on real GPUs
    if (!this.isSoftwareGl) {
      this.renderer.compile(this.scene, this.camera);
    }

    // Bind input & resize listeners
    this.input.attach();
    window.addEventListener('resize', this.onResize);
    this.renderer.domElement.addEventListener('pointerdown', this.onPointerDown);
    window.addEventListener('pointermove', this.onPointerMove);
    window.addEventListener('pointerup', this.onPointerUp);
    this.renderer.domElement.addEventListener('wheel', this.onWheel, { passive: true });

    // Start loop
    this.lastTimeMs = performance.now();
    this.scheduleNextFrame();
  }

  private buildGarageShowroom(): void {
    this.garageGroup = new THREE.Group();
    this.garageGroup.position.set(0, 260, 0); // isolated skybox studio well above city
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

    // Elevated rotating plinth turntable with brushed aluminum bevel ring
    const plinth = new THREE.Mesh(
      new THREE.CylinderGeometry(4.15, 4.5, 0.28, 48),
      new THREE.MeshStandardMaterial({
        color: 0x1e2633,
        roughness: 0.28,
        metalness: 0.62,
        envMapIntensity: 0.65,
      }),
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

    // Overhead suspended softbox studio canopy + structural dark-steel truss beams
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

    // Architectural concrete showroom cyclorama wall + vertical steel pilasters + backlit louver bays
    const wall = new THREE.Mesh(
      new THREE.CylinderGeometry(16, 16, 10, 40, 1, true),
      new THREE.MeshStandardMaterial({ color: 0x334155, roughness: 0.72, metalness: 0.18, side: THREE.BackSide }),
    );
    wall.position.y = 5.0;
    this.garageGroup.add(wall);

    const dadoRing = new THREE.Mesh(
      new THREE.CylinderGeometry(15.85, 15.85, 1.45, 40, 1, true),
      new THREE.MeshStandardMaterial({ color: 0x475569, roughness: 0.56, metalness: 0.35, side: THREE.BackSide }),
    );
    dadoRing.position.y = 0.72;
    this.garageGroup.add(dadoRing);

    const ribGeo = new THREE.BoxGeometry(0.55, 9.6, 0.72);
    const ribMat = new THREE.MeshStandardMaterial({ color: 0x3b485e, roughness: 0.48, metalness: 0.6 });
    const bayCabGeo = new THREE.BoxGeometry(2.6, 1.15, 0.62);
    const bayCabMat = new THREE.MeshStandardMaterial({ color: 0x263244, roughness: 0.38, metalness: 0.72 });
    const accentGeo = new THREE.BoxGeometry(0.08, 4.8, 0.08);
    const accentCyan = new THREE.MeshBasicMaterial({ color: 0x38bdf8 });
    const accentAmber = new THREE.MeshBasicMaterial({ color: 0xf59e0b });
    for (let i = 0; i < 16; i++) {
      const a = (i / 16) * Math.PI * 2;
      const rx = Math.sin(a) * 15.1;
      const rz = Math.cos(a) * 15.1;
      const rib = new THREE.Mesh(ribGeo, ribMat);
      rib.position.set(rx, 4.8, rz);
      rib.rotation.y = a;
      this.garageGroup.add(rib);

      if (i % 2 === 0) {
        const strip = new THREE.Mesh(accentGeo, i % 4 === 0 ? accentCyan : accentAmber);
        strip.position.set(Math.sin(a) * 14.7, 2.8, Math.cos(a) * 14.7);
        strip.rotation.y = a;
        this.garageGroup.add(strip);
      } else {
        // Low rolling tool cabinets & equipment bays against garage wall
        const ca = a + Math.PI / 16;
        const cab = new THREE.Mesh(bayCabGeo, bayCabMat);
        cab.position.set(Math.sin(ca) * 14.6, 0.58, Math.cos(ca) * 14.6);
        cab.rotation.y = ca;
        this.garageGroup.add(cab);
      }
    }

    // Balanced automotive studio photography lighting rig
    const studioSpot = new THREE.PointLight(0xffffff, 7.5, 36);
    studioSpot.position.set(0, 4.9, 0.6);
    this.garageGroup.add(studioSpot);

    const studioRim = new THREE.PointLight(0xffcf87, 5.2, 34);
    studioRim.position.set(-7.5, 2.8, -6.5);
    this.garageGroup.add(studioRim);

    const studioFill = new THREE.PointLight(0x93c5fd, 4.8, 34);
    studioFill.position.set(8.0, 2.8, 6.2);
    this.garageGroup.add(studioFill);

    const studioBack = new THREE.PointLight(0xe2e8f0, 4.2, 32);
    studioBack.position.set(0, 2.8, -10.5);
    this.garageGroup.add(studioBack);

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

    // Dimmer preview gate showing the *next* intersection turn around the corner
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

    // Sleek glowing asphalt racing-line chevrons guiding player smoothly down active road leg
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
    const chevMat = new THREE.MeshBasicMaterial({
      color: 0xffffff,
      transparent: true,
      opacity: 0.72,
      depthWrite: false,
      side: THREE.DoubleSide,
    });
    this.racingLineMesh = new THREE.InstancedMesh(chevGeo, chevMat, 60);
    this.racingLineMesh.visible = false;
    this.racingLineMesh.frustumCulled = false;
    this.scene.add(this.racingLineMesh);

    // High-visibility amber/white outer corner apex warning barrier boards on sharp turns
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
    const lRing = new THREE.Mesh(
      new THREE.TorusGeometry(6.5, 0.35, 8, 32),
      new THREE.MeshBasicMaterial({ color: 0xf43f5e }),
    );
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
    const eRing = new THREE.Mesh(
      new THREE.TorusGeometry(7.2, 0.4, 8, 32),
      new THREE.MeshBasicMaterial({ color: 0x10b981 }),
    );
    eRing.rotation.x = Math.PI / 2;
    eRing.position.y = 0.25;
    this.extractBeacon.add(eBeam, eRing);
    this.extractBeacon.visible = false;
    this.scene.add(this.extractBeacon);
  }

  private buildTraffic(): void {
    const paintConfigs: { color: string; accent: string; plate: string; finish: 'metallic' | 'gloss' | 'pearlescent' }[] = [
      { color: '#dc2626', accent: '#f8fafc', plate: 'VSP-104', finish: 'gloss' },
      { color: '#f8fafc', accent: '#0ea5e9', plate: 'CAL-882', finish: 'pearlescent' },
      { color: '#2563eb', accent: '#e2e8f0', plate: 'MRD-512', finish: 'metallic' },
      { color: '#f59e0b', accent: '#0f172a', plate: 'SUN-209', finish: 'metallic' },
      { color: '#10b981', accent: '#0f172a', plate: 'BAY-441', finish: 'metallic' },
      { color: '#ea580c', accent: '#1e293b', plate: 'APX-773', finish: 'gloss' },
      { color: '#cbd5e1', accent: '#334155', plate: 'GLX-318', finish: 'metallic' },
      { color: '#0f172a', accent: '#f59e0b', plate: 'SLV-990', finish: 'metallic' },
    ];
    const trafficSpecs = [VEHICLES[0], VEHICLES[1], VEHICLES[2], VEHICLES[3], VEHICLES[4], VEHICLES[5]];
    for (let i = 0; i < 24; i++) {
      const spec = trafficSpecs[i % trafficSpecs.length];
      const pc = paintConfigs[i % paintConfigs.length];
      const custom = createDefaultCustomization(spec);
      custom.paintColor = pc.color;
      custom.paintAccent = pc.accent;
      custom.paintFinish = pc.finish;
      custom.licensePlate = pc.plate;
      custom.neonEnabled = false;
      custom.rims = i % 4;
      custom.spoiler = i % 3 === 0 ? 2 : 1;
      const rig = buildVehicleMesh(spec, custom);
      const axis: 'x' | 'z' = i % 2 === 0 ? 'z' : 'x';
      const line = i < 4 ? 0 : ROAD_GRID_LINES[i % ROAD_GRID_LINES.length];
      const dir: 1 | -1 = i % 4 < 2 ? 1 : -1;
      const pos = i < 4 ? -125 + i * 38 : ((i * 137) % 920) - 460;
      this.scene.add(rig.root);
      this.trafficCars.push({
        rig,
        axis,
        laneCoord: line + (dir === 1 ? 5.2 : -5.2),
        pos,
        dir,
        speed: 11 + (i % 5) * 2.4,
      });
    }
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
    const isDay = weather === 'day';
    let bg = 0x070a10;
    let fogDensity = 0.0022;
    let keyInt = 1.3;
    let keyCol = 0xffe8c2;
    let hemiSky = 0x64748b;
    let hemiGround = 0x080a0e;
    let hemiInt = 0.54;

    if (weather === 'light-rain') {
      bg = 0x080b12;
      fogDensity = 0.0031;
      keyInt = 1.1;
      hemiInt = 0.56;
    } else if (weather === 'heavy-rain') {
      bg = 0x05070c;
      fogDensity = 0.0042;
      keyInt = 0.92;
      hemiInt = 0.5;
    } else if (weather === 'sunset') {
      bg = 0xd98a6c;
      fogDensity = 0.00125;
      keyCol = 0xffbd6b;
      keyInt = 2.45;
      hemiSky = 0xfbbf72;
      hemiGround = 0x3b2c44;
      hemiInt = 0.95;
    } else if (weather === 'day') {
      bg = 0xb4d5f2;
      fogDensity = 0.00056;
      keyCol = 0xfff6e3;
      keyInt = 2.65;
      hemiSky = 0xcfeaff;
      hemiGround = 0x646e78;
      hemiInt = 1.18;
    }

    this.scene.background = new THREE.Color(bg);
    this.scene.fog = new THREE.FogExp2(bg, fogDensity);
    if (this.mode !== 'garage') {
      const targetEnv = isDay
        ? this.dayEnvTex
        : weather === 'sunset'
          ? this.sunsetEnvTex
          : this.nightEnvTex;
      if (targetEnv) this.scene.environment = targetEnv.texture;
    }
    this.scene.environmentIntensity =
      weather === 'day' ? 0.92 : weather === 'sunset' ? 0.85 : weather === 'heavy-rain' ? 0.62 : 0.72;
    this.bloomPass && (this.bloomPass.strength = isDay ? 0.04 : weather === 'sunset' ? 0.14 : 0.34);
    this.renderer && (this.renderer.toneMappingExposure = isDay ? 1.02 : 1.15);
    this.keyLight.color.setHex(keyCol);
    this.keyLight.intensity = keyInt;
    this.hemiLight.color.setHex(hemiSky);
    this.hemiLight.groundColor.setHex(hemiGround);
    this.hemiLight.intensity = hemiInt;
    this.rainMesh && (this.rainMesh.visible = weather === 'light-rain' || weather === 'heavy-rain');
    this.city?.applyTimeOfDay(weather);

    if (this.playerRig) this.applyRigLighting(this.playerRig, weather);
    for (const tc of this.trafficCars) this.applyRigLighting(tc.rig, weather);
    for (const rig of this.aiRigs.values()) this.applyRigLighting(rig, weather);
    for (const rig of this.policeRigs.values()) this.applyRigLighting(rig, weather);
  }

  public syncSave(save: SaveDataV1, rebuildCar = false): void {
    const prevWeather = this.save?.settings.weather;
    this.save = save;
    this.audio.updateSettings(save.settings);
    this.input.setBindings(save.settings.keyBindings);
    if (prevWeather !== save.settings.weather) {
      this.applyWeatherMood(save.settings.weather);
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
    const spec = getVehicleSpec(vehicleId);
    this.rebuildGarageRig(spec, custom);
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
    const s = spec ?? this.activeSpec;
    const c = custom ?? this.activeCustom;
    this.garageRig = buildVehicleMesh(s, c, { hideBeams: true });
    for (const hm of this.garageRig.headlightMats) hm.emissiveIntensity = 0.95;
    this.garageCarAnchor.add(this.garageRig.root);
  }

  public setMode(mode: EngineMode): void {
    this.mode = mode;
    if (mode === 'garage') {
      this.city.group.visible = false;
      this.playerRig.root.visible = false;
      this.garageGroup.visible = true;
      this.rainMesh.visible = false;
      this.scene.background = new THREE.Color(0x131a29);
      this.scene.fog = new THREE.FogExp2(0x131a29, 0.011);
      if (this.nightEnvTex) this.scene.environment = this.nightEnvTex.texture;
      this.scene.environmentIntensity = 1.15;
      this.keyLight.intensity = 2.0;
      this.hemiLight.intensity = 0.95;
      this.bloomPass && (this.bloomPass.strength = 0.2);
      this.rebuildGarageRig();
    } else {
      this.city.group.visible = true;
      this.playerRig.root.visible = true;
      this.garageGroup.visible = false;
      this.applyWeatherMood(this.save.settings.weather);
    }
    if (mode === 'driving') {
      this.audio.unlock();
      this.input.clear();
    }
  }

  public unlockAudio(): void {
    this.audio.unlock();
  }

  public setTouchInput(partial: Partial<VirtualTouchInput>): void {
    this.input.setTouchInput(partial);
  }

  public cycleCamera(): CameraMode {
    const idx = CAMERA_MODES.indexOf(this.cameraMode);
    this.cameraMode = CAMERA_MODES[(idx + 1) % CAMERA_MODES.length];
    return this.cameraMode;
  }

  public teleportTo(x: number, z: number, heading = 0): void {
    this.physics = createInitialPhysicsState(x, z, heading, this.activeSpec);
    this.playerRig.root.position.set(x, this.physics.y, z);
    this.playerRig.root.rotation.y = heading;
    const fwdX = -Math.sin(heading);
    const fwdZ = -Math.cos(heading);
    this.camPos.set(x - fwdX * 9.5, 4.2, z - fwdZ * 9.5);
    this.camLook.set(x + fwdX * 10, 1.4, z + fwdZ * 10);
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
    this.physics.damage = Math.max(0, this.physics.damage - 0.15);
  }

  public triggerPursuitDemo(): void {
    this.audio.unlock();
    addHeat(this.police, 180);
  }

  public startEvent(event: RaceEventDef): void {
    this.audio.unlock();
    this.activeEvent = event;
    this.clearAiRacers();
    this.eventCountdown = event.type === 'drag' ? 0 : 3.0;
    this.lastBeepSec = 3;
    // Hide free-roam glowing event rings & vertical beams while racing!
    for (const marker of this.city.eventMarkers.values()) {
      marker.visible = false;
    }
    this.raceTimer = 0;
    this.playerCheckpoint = 0;
    this.playerLap = 1;
    this.racePeakSpeed = 0;
    this.dragState = event.type === 'drag' ? createInitialDragState() : null;
    this.extractionState = null;

    this.physics = createInitialPhysicsState(event.startPos.x, event.startPos.z, event.startHeading, this.activeSpec);
    this.playerRig.root.position.set(event.startPos.x, 0, event.startPos.z);
    this.playerRig.root.rotation.y = event.startHeading;

    if (event.type === 'drag') {
      this.dragStartX = event.startPos.x;
      this.dragStartZ = event.startPos.z;
      this.dragOpponentTime = Math.max(9.2, (event.targetTime ?? 11.8) + (Math.random() - 0.5) * 0.8);
    }

    if (event.type === 'interception') {
      this.police = createInitialPoliceSystem();
      addHeat(this.police, 270); // Immediate Heat 3 pursuit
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

    // Spawn AI opponents for race modes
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
        const sideOffset = event.type === 'drag' ? 5.6 : (gridOffsets[i]?.[0] ?? 4.4);
        const fwdOffset = event.type === 'drag' ? 0 : (gridOffsets[i]?.[1] ?? 8.5);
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
    this.camPos.set(
      event.startPos.x + Math.sin(event.startHeading) * 11,
      4.5,
      event.startPos.z + Math.cos(event.startHeading) * 11,
    );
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
    // Restore free-roam event trigger rings when returning to open world
    for (const marker of this.city.eventMarkers.values()) {
      marker.visible = true;
    }
    this.clearAiRacers();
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

    // Position primary active checkpoint gate
    this.checkpointGate.position.set(cp.x, 0, cp.z);
    if (nextCp && (nextCp.x !== cp.x || nextCp.z !== cp.z)) {
      this.checkpointGate.rotation.y = Math.atan2(-(nextCp.x - cp.x), -(nextCp.z - cp.z));
    } else {
      this.checkpointGate.rotation.y = Math.atan2(-(cp.x - prevCp.x), -(cp.z - prevCp.z));
    }
    this.checkpointGate.visible = true;

    // Position dimmer preview gate at next checkpoint downrange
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

    // Build dynamic ground racing-line chevrons along active road segment!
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
      const distFromStart = segLen * frac;
      // Leave clearance right in front of the player's starting hood on leg 0
      if (this.playerCheckpoint === 0 && this.playerLap === 1 && distFromStart < 20) continue;
      _dummy.position.set(prevCp.x + segDx * frac, 0.065, prevCp.z + segDz * frac);
      _dummy.rotation.set(0, segHeading, 0);
      _dummy.scale.set(1, 1, 1);
      _dummy.updateMatrix();
      this.racingLineMesh.setMatrixAt(instIdx, _dummy.matrix);
      const distLeft = segLen * (1 - frac);
      // Shift chevron color cyan -> amber approaching braking zone before turn!
      _color.setHex(nextCp && distLeft < 68 ? 0xf59e0b : 0x22d3ee);
      this.racingLineMesh.setColorAt(instIdx, _color);
      instIdx += 1;
    }

    // Also add 5 preview chevrons turning onto the next road leg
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

      // Place high-visibility corner apex warning barriers on the OUTSIDE shoulder of 90-deg turns!
      const dot = dirX * nDirX + dirZ * nDirZ;
      if (dot < 0.65) {
        this.cornerChevronGroup.position.set(cp.x + dirX * 15, 0, cp.z + dirZ * 15);
        this.cornerChevronGroup.rotation.y = Math.atan2(dirX, dirZ);
        this.cornerChevronGroup.visible = true;
      } else {
        this.cornerChevronGroup.visible = false;
      }
    } else {
      this.cornerChevronGroup.visible = false;
    }

    // Hide unused chevron instances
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

  private spawnParticle(
    x: number,
    y: number,
    z: number,
    vx: number,
    vy: number,
    vz: number,
    size: number,
    life: number,
    colorHex: number,
  ): void {
    const slot = this.particles[this.particleCursor];
    this.particleCursor = (this.particleCursor + 1) % this.particles.length;
    slot.active = true;
    slot.x = x;
    slot.y = y;
    slot.z = z;
    slot.vx = vx;
    slot.vy = vy;
    slot.vz = vz;
    slot.life = life;
    slot.maxLife = life;
    slot.size = size;
    slot.colorHex = colorHex;
  }

  private scheduleNextFrame(): void {
    if (this.disposed) return;
    if (this.isSoftwareGl) {
      this.isTimeoutFrame = true;
      const gl = this.renderer.getContext() as WebGL2RenderingContext;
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
    const rawDt = Math.max(0.001, (now - this.lastTimeMs) / 1000);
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

    if (this.mode === 'garage') {
      this.updateGarageCamera(dt);
      this.composer.render();
      this.scheduleNextFrame();
      return;
    }

    if (this.mode === 'title') {
      this.updateTitleShowcase(dt);
      this.updateTraffic(dt);
      this.city.updatePedestrians(dt, this.elapsedSec);
      this.composer.render();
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
      this.composer.render();
      this.scheduleNextFrame();
      return;
    }

    // Active driving simulation (fixed 60 Hz accumulator)
    const input = this.input.poll();
    if (input.pause) {
      this.callbacks.onPauseRequest();
    }
    if (input.cameraCycle) {
      this.cycleCamera();
    }
    if (input.reset) {
      this.resetPlayerVehicle();
    }
    if (input.muteToggle) {
      this.callbacks.onMuteToggle();
    }

    // Check nearby event quick-interact in free roam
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

    const owned = this.save.ownedVehicles[this.save.selectedVehicleId];
    const stats = computeVehicleStats(
      this.activeSpec,
      owned ? owned.upgrades : {
        engine: 0, turbo: 0, ecu: 0, intake: 0, exhaust: 0, gearbox: 0,
        suspension: 0, brakes: 0, tires: 0, differential: 0, nitrous: 0,
      },
    );

    const fixedStep = 1 / 60;
    this.accumulator = Math.min(0.15, this.accumulator + dt);
    const lockCar =
      this.eventCountdown > 0 ||
      (this.dragState !== null && (this.dragState.phase === 'staging' || this.dragState.phase === 'countdown'));

    while (this.accumulator >= fixedStep) {
      const stepRes = stepVehiclePhysics(this.physics, {
        dt: fixedStep,
        spec: this.activeSpec,
        stats,
        input,
        weather: this.save.settings.weather,
        manualTransmission: this.save.settings.manualTransmission,
        colliders: this.city.colliders,
        disableMovement: lockCar,
      });

      if (stepRes.collided && stepRes.impactSpeed > 4.5) {
        this.trauma = Math.min(1, this.trauma + Math.min(0.6, stepRes.impactSpeed / 30));
        this.audio.playCollision(stepRes.impactSpeed);
        if (!this.activeEvent) addHeat(this.police, 10);
        for (let i = 0; i < 6; i++) {
          this.spawnParticle(
            this.physics.x,
            0.7,
            this.physics.z,
            (Math.random() - 0.5) * 14,
            2 + Math.random() * 6,
            (Math.random() - 0.5) * 14,
            0.22,
            0.35,
            0xf59e0b,
          );
        }
      }
      if (stepRes.gearChanged) {
        this.audio.playShiftPop();
      }
      this.accumulator -= fixedStep;
    }

    if (this.physics.speedKmh > this.racePeakSpeed) {
      this.racePeakSpeed = this.physics.speedKmh;
    }

    // Countdown & active race timer
    if (this.activeEvent && this.activeEvent.type !== 'drag') {
      if (this.eventCountdown > 0) {
        this.eventCountdown = Math.max(0, this.eventCountdown - dt);
        const ceil = Math.ceil(this.eventCountdown);
        if (ceil < this.lastBeepSec && ceil >= 0) {
          this.lastBeepSec = ceil;
          this.audio.playCountdownBeep(ceil === 0);
        }
      } else {
        this.raceTimer += dt;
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
        dt,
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
        opp.wheelSpin += (opp.speedKmh / 3.6) * dt * 2.5;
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
      this.extractionState.timeRemaining = Math.max(0, this.extractionState.timeRemaining - dt);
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
        this.finishCurrentEvent({
          position: 1,
          finishTimeSec: this.raceTimer,
          extractionSuccess: true,
        });
      } else if (this.extractionState.timeRemaining <= 0) {
        this.extractionState.phase = 'failed';
        this.extractionState.active = false;
        this.finishCurrentEvent({
          position: 2,
          finishTimeSec: this.raceTimer,
          extractionSuccess: false,
        });
      }
      this.extractionState.rivalDistanceM = Math.round(
        this.extractionState.recovered ? distExt : distLock,
      );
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
      const distCp = Math.hypot(this.physics.x - cp.x, this.physics.z - cp.z);
      if (distCp < 24) {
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

    // Step AI racers (strict road-corridor pure pursuit + peer separation + player bump check)
    if (this.activeEvent && this.activeEvent.type !== 'drag' && this.eventCountdown <= 0) {
      const cpLen = Math.max(1, this.activeEvent.checkpoints.length);
      const cpNow = this.activeEvent.checkpoints[this.playerCheckpoint % cpLen];
      const distPlayer = cpNow ? Math.hypot(this.physics.x - cpNow.x, this.physics.z - cpNow.z) : 0;
      const playerProgress = (this.playerLap - 1) * cpLen + this.playerCheckpoint - distPlayer * 0.002;
      const isLapRace = this.activeEvent.type === 'circuit' || this.activeEvent.type === 'rival';
      for (const r of this.aiRacers) {
        stepAiRacer(
          r,
          this.activeEvent.checkpoints,
          this.activeEvent.laps,
          isLapRace,
          dt,
          this.raceTimer,
          playerProgress,
          this.save.settings.difficulty,
          this.aiRacers,
          this.activeEvent.startPos,
        );
        // Wheel-to-wheel physical bump check with player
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
          this.trauma = Math.min(1, this.trauma + 0.16);
          this.audio.playCollision(8);
        }
      }
    }

    // Step Police Pursuit FSM
    const polRes = stepPoliceSystem(
      this.police,
      this.physics,
      dt,
      this.save.settings.difficulty,
      Boolean(this.activeEvent && this.activeEvent.type !== 'interception' && this.activeEvent.type !== 'extraction'),
    );
    if (polRes.rammed) {
      this.trauma = Math.min(1, this.trauma + 0.35);
      this.audio.playCollision(polRes.ramImpact);
    }
    if (polRes.escaped) {
      this.audio.playResultCue(true);
      this.callbacks.onPursuitEscaped(polRes.escapeBonusCash);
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

    // Sync visual 3D rigs
    this.syncPlayerVisuals();
    this.syncPoliceVisuals();
    this.syncAiVisuals();
    this.updateTraffic(dt);
    this.city.updatePedestrians(dt, this.elapsedSec);
    this.updateParticlesAndRain(dt);
    this.updateDrivingCamera(dt);

    // Move shadow frustum softly with player so shadows stay crisp across Vesper City
    this.keyLight.position.set(this.physics.x + 100, 160, this.physics.z + 80);
    this.keyLight.target.position.set(this.physics.x, 0, this.physics.z);
    this.keyLight.target.updateMatrixWorld();

    // Update procedural audio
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
    });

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

    // Throttled HUD snapshot push (~12 Hz)
    this.hudTimer += dt;
    if (this.hudTimer >= 0.08) {
      this.hudTimer = 0;
      this.emitHudSnapshot(nearbyEvent);
    }

    this.composer.render();
    this.scheduleNextFrame();
  };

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
  }

  private syncPlayerVisuals(): void {
    const r = this.playerRig;
    r.root.position.set(this.physics.x, this.physics.y, this.physics.z);
    r.root.rotation.y = this.physics.heading;

    if (r.isBike) {
      r.bodyGroup.rotation.z = THREE.MathUtils.clamp(this.physics.steerAngle * 0.85, -0.45, 0.45);
    } else {
      r.bodyGroup.rotation.z = this.physics.suspensionRoll;
      r.bodyGroup.rotation.x = this.physics.suspensionPitch;
    }

    for (const w of r.wheels) {
      w.rotation.x = -this.physics.wheelSpin;
    }
    for (const fp of r.frontWheelPivots) {
      fp.rotation.y = this.physics.steerAngle;
    }
    for (const mat of r.brakeLightMats) {
      mat.emissiveIntensity = this.physics.braking ? 5.2 : 1.8;
    }
    for (const fl of r.flameMeshes) {
      fl.visible = this.physics.nitrousActive || this.physics.shiftCooldown > 0.08;
      if (fl.visible) {
        const s = 0.85 + Math.random() * 0.55;
        fl.scale.set(1, s, 1);
      }
    }

    // Emit tire smoke / nitrous trails into pooled ring buffer
    if (this.physics.isDrifting || this.physics.burnout) {
      const side = Math.random() > 0.5 ? 0.8 : -0.8;
      const rx = Math.cos(this.physics.heading) * side;
      const rz = -Math.sin(this.physics.heading) * side;
      const bx = Math.sin(this.physics.heading) * 1.4;
      const bz = Math.cos(this.physics.heading) * 1.4;
      this.spawnParticle(
        this.physics.x + rx + bx,
        0.28,
        this.physics.z + rz + bz,
        (Math.random() - 0.5) * 1.8,
        1.2 + Math.random() * 1.4,
        (Math.random() - 0.5) * 1.8,
        0.65,
        0.7,
        0xcbd5e1,
      );
    }
    if (this.physics.nitrousActive) {
      const bx = Math.sin(this.physics.heading) * 2.3;
      const bz = Math.cos(this.physics.heading) * 2.3;
      this.spawnParticle(
        this.physics.x + bx,
        0.48,
        this.physics.z + bz,
        (Math.random() - 0.5) * 1.2,
        0.4,
        (Math.random() - 0.5) * 1.2,
        0.42,
        0.26,
        0x22d3ee,
      );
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
          policeArchetype: u.archetype,
        });
        this.applyRigLighting(rig, this.save.settings.weather);
        this.scene.add(rig.root);
        this.policeRigs.set(u.id, rig);
      }
      rig.root.position.set(u.x, 0, u.z);
      rig.root.rotation.y = u.heading;
      const redOn = Math.sin(u.sirenPhase) > 0;
      if (rig.policeLightRed) rig.policeLightRed.emissiveIntensity = redOn ? 6.5 : 0.4;
      if (rig.policeLightBlue) rig.policeLightBlue.emissiveIntensity = !redOn ? 6.5 : 0.4;
    }
  }

  private syncAiVisuals(): void {
    for (const r of this.aiRacers) {
      const rig = this.aiRigs.get(r.id);
      if (!rig) continue;
      rig.root.position.set(r.x, 0, r.z);
      rig.root.rotation.y = r.heading;
      for (const w of rig.wheels) w.rotation.x = -r.wheelSpin;
    }
  }

  private updateTraffic(dt: number): void {
    for (const tc of this.trafficCars) {
      tc.pos += tc.dir * tc.speed * dt;
      if (tc.pos > WORLD_HALF_SIZE - 30) tc.pos = -WORLD_HALF_SIZE + 30;
      if (tc.pos < -WORLD_HALF_SIZE + 30) tc.pos = WORLD_HALF_SIZE - 30;

      const x = tc.axis === 'z' ? tc.laneCoord : tc.pos;
      const z = tc.axis === 'z' ? tc.pos : tc.laneCoord;
      const heading =
        tc.axis === 'z'
          ? tc.dir === 1
            ? Math.PI
            : 0
          : tc.dir === 1
            ? -Math.PI / 2
            : Math.PI / 2;

      tc.rig.root.position.set(x, 0, z);
      tc.rig.root.rotation.y = heading;

      // Simple player bump check against traffic
      if (this.mode === 'driving') {
        const dx = this.physics.x - x;
        const dz = this.physics.z - z;
        const dist = Math.hypot(dx, dz);
        if (dist < 3.4) {
          const nx = dx / Math.max(0.1, dist);
          const nz = dz / Math.max(0.1, dist);
          this.physics.x += nx * (3.4 - dist);
          this.physics.z += nz * (3.4 - dist);
          this.physics.vx += nx * 7;
          this.physics.vz += nz * 7;
          this.trauma = Math.min(1, this.trauma + 0.25);
          this.audio.playCollision(12);
          if (!this.activeEvent) addHeat(this.police, 14);
        }
      }
    }
  }

  private updateParticlesAndRain(dt: number): void {
    for (let i = 0; i < this.particles.length; i++) {
      const p = this.particles[i];
      if (!p.active) {
        _dummy.position.set(0, -999, 0);
        _dummy.scale.set(0.01, 0.01, 0.01);
        _dummy.updateMatrix();
        this.particleMesh.setMatrixAt(i, _dummy.matrix);
        continue;
      }
      p.life -= dt;
      if (p.life <= 0) {
        p.active = false;
        continue;
      }
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.z += p.vz * dt;
      const t = 1 - p.life / p.maxLife;
      const s = p.size * (1 + t * 1.4);
      _dummy.position.set(p.x, p.y, p.z);
      _dummy.scale.set(s, s, s);
      _dummy.quaternion.copy(this.camera.quaternion);
      _dummy.updateMatrix();
      this.particleMesh.setMatrixAt(i, _dummy.matrix);
      _color.setHex(p.colorHex);
      this.particleMesh.setColorAt(i, _color);
    }
    this.particleMesh.instanceMatrix.needsUpdate = true;
    if (this.particleMesh.instanceColor) this.particleMesh.instanceColor.needsUpdate = true;

    if (this.rainMesh.visible) {
      const isHeavy = this.save.settings.weather === 'heavy-rain';
      const activeCount = isHeavy ? this.rainDrops.length : Math.floor(this.rainDrops.length * 0.5);
      for (let i = 0; i < this.rainDrops.length; i++) {
        if (i >= activeCount) {
          _dummy.position.set(0, -999, 0);
          _dummy.scale.set(0.01, 0.01, 0.01);
          _dummy.updateMatrix();
          this.rainMesh.setMatrixAt(i, _dummy.matrix);
          continue;
        }
        const d = this.rainDrops[i];
        d.y -= d.s * dt;
        if (d.y < 0) {
          d.y = 32;
          d.x = (Math.random() - 0.5) * 90;
          d.z = (Math.random() - 0.5) * 90;
        }
        _dummy.position.set(this.physics.x + d.x, d.y, this.physics.z + d.z);
        _dummy.scale.set(1, isHeavy ? 1.4 : 1.0, 1);
        _dummy.rotation.set(0, 0, 0.08);
        _dummy.updateMatrix();
        this.rainMesh.setMatrixAt(i, _dummy.matrix);
      }
      this.rainMesh.instanceMatrix.needsUpdate = true;
    }

    // Pulse event marker rings gently & blink skyscraper red aviation beacons
    for (const mg of this.city.eventMarkers.values()) {
      mg.rotation.y += dt * 0.8;
    }
    const beaconOn = Math.sin(this.elapsedSec * 3.2) > 0.25;
    for (const b of this.city.beaconLights) {
      b.visible = beaconOn;
    }
  }

  private updateTitleShowcase(dt: number): void {
    // Low dramatic front-3/4 orbit showcasing hero headlights, hood, wheels, and neon skyline
    const carX = 0;
    const carZ = -78;
    const heading = 0.42;
    this.physics.x = carX;
    this.physics.z = carZ;
    this.physics.heading = heading;
    this.playerRig.root.position.set(carX, 0, carZ);
    this.playerRig.root.rotation.y = heading;

    const fwdX = -Math.sin(heading);
    const fwdZ = -Math.cos(heading);
    const rightX = Math.cos(heading);
    const rightZ = -Math.sin(heading);

    const sway = Math.sin(this.elapsedSec * 0.22) * 1.35;
    const distFwd = 6.9;
    const distSide = 4.4 + sway;
    const cx = carX + fwdX * distFwd + rightX * distSide;
    const cz = carZ + fwdZ * distFwd + rightZ * distSide;
    const cy = 2.05 + Math.sin(this.elapsedSec * 0.35) * 0.18;
    this.camera.position.set(cx, cy, cz);
    this.camera.lookAt(carX - rightX * 0.4, 1.05, carZ - rightZ * 0.4);
    this.camera.fov = THREE.MathUtils.damp(this.camera.fov, 50, 4, dt);
    this.camera.updateProjectionMatrix();
  }

  private updateGarageCamera(dt: number): void {
    if (!this.isDraggingGarage) {
      this.garageYaw += dt * 0.2;
    }
    const y = 260 + 0.65 + Math.sin(this.garagePitch) * this.garageDist;
    const horiz = Math.cos(this.garagePitch) * this.garageDist;
    this.camera.position.set(Math.sin(this.garageYaw) * horiz, y, Math.cos(this.garageYaw) * horiz);
    this.camera.lookAt(0, 260.25, 0);
    this.camera.fov = THREE.MathUtils.damp(this.camera.fov, 44, 5, dt);
    this.camera.updateProjectionMatrix();
  }

  private updateDrivingCamera(dt: number): void {
    const p = this.physics;
    const fwdX = -Math.sin(p.heading);
    const fwdZ = -Math.cos(p.heading);
    const rightX = Math.cos(p.heading);
    const rightZ = -Math.sin(p.heading);

    this.trauma = Math.max(0, this.trauma - dt * 1.9);
    const shake = this.trauma * this.trauma * 0.38 * this.save.settings.cameraShakeScale;

    if (this.cameraMode === 'chase' || this.cameraMode === 'close-chase') {
      const dist = this.cameraMode === 'chase' ? 8.2 + (p.speedKmh / 350) * 1.8 : 6.1;
      const height = this.cameraMode === 'chase' ? 3.25 : 2.35;
      _v1.set(
        p.x - fwdX * dist + rightX * (p.steerAngle * -1.4),
        p.y + height,
        p.z - fwdZ * dist + rightZ * (p.steerAngle * -1.4),
      );
      _v2.set(p.x + fwdX * 14, p.y + 1.3, p.z + fwdZ * 14);
      const damp = 1 - Math.exp(-9.5 * dt);
      this.camPos.lerp(_v1, damp);
      this.camLook.lerp(_v2, damp);
      this.camera.position.copy(this.camPos);
      this.camera.lookAt(this.camLook);
    } else if (this.cameraMode === 'hood') {
      this.camera.position.set(p.x + fwdX * 0.85, p.y + 1.28, p.z + fwdZ * 0.85);
      this.camera.lookAt(p.x + fwdX * 30, p.y + 1.0, p.z + fwdZ * 30);
    } else if (this.cameraMode === 'cockpit') {
      this.camera.position.set(p.x - fwdX * 0.15 + rightX * -0.26, p.y + 1.18, p.z - fwdZ * 0.15 + rightZ * -0.26);
      this.camera.lookAt(p.x + fwdX * 26, p.y + 1.05, p.z + fwdZ * 26);
    } else if (this.cameraMode === 'bumper') {
      this.camera.position.set(p.x + fwdX * 2.1, p.y + 0.62, p.z + fwdZ * 2.1);
      this.camera.lookAt(p.x + fwdX * 32, p.y + 0.55, p.z + fwdZ * 32);
    } else {
      // Cinematic replay orbit
      const a = this.elapsedSec * 0.55;
      this.camera.position.set(p.x + Math.sin(a) * 10.5, p.y + 4.2, p.z + Math.cos(a) * 10.5);
      this.camera.lookAt(p.x, p.y + 1.1, p.z);
    }

    if (shake > 0.001) {
      this.camera.position.x += (Math.random() - 0.5) * shake;
      this.camera.position.y += (Math.random() - 0.5) * shake;
    }

    const targetFov = 60 + Math.min(20, (p.speedKmh / 340) * 16) + (p.nitrousActive ? 8 : 0);
    this.camera.fov = THREE.MathUtils.damp(this.camera.fov, targetFov, 6, dt);
    this.camera.updateProjectionMatrix();
  }

  private emitHudSnapshot(nearbyEvent: RaceEventDef | null): void {
    const dist = getDistrictAt(this.physics.x, this.physics.z);
    const blips: MinimapBlip[] = [];

    for (const ev of RACE_EVENTS) {
      if (!this.activeEvent) {
        blips.push({
          x: ev.startPos.x,
          z: ev.startPos.z,
          type: 'event',
          color: ev.type === 'extraction' ? '#f43f5e' : ev.type === 'drift' ? '#e879f9' : '#22d3ee',
        });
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
      cameraMode: this.cameraMode,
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
    });
  }

  private onResize = () => {
    if (this.disposed) return;
    const width = Math.max(1, this.container.clientWidth || window.innerWidth);
    const height = Math.max(1, this.container.clientHeight || window.innerHeight);
    this.camera.aspect = width / height;
    this.camera.updateProjectionMatrix();
    this.renderer.setSize(width, height);
    this.composer?.setSize(width, height);
  };

  private onPointerDown = (e: PointerEvent) => {
    this.audio.unlock();
    if (this.mode === 'garage') {
      this.isDraggingGarage = true;
      this.lastPointerX = e.clientX;
      this.lastPointerY = e.clientY;
    }
  };

  private onPointerMove = (e: PointerEvent) => {
    if (!this.isDraggingGarage || this.mode !== 'garage') return;
    const dx = e.clientX - this.lastPointerX;
    const dy = e.clientY - this.lastPointerY;
    this.lastPointerX = e.clientX;
    this.lastPointerY = e.clientY;
    this.garageYaw -= dx * 0.008;
    this.garagePitch = Math.max(0.08, Math.min(0.75, this.garagePitch + dy * 0.006));
  };

  private onPointerUp = () => {
    this.isDraggingGarage = false;
  };

  private onWheel = (e: WheelEvent) => {
    if (this.mode === 'garage') {
      this.garageDist = Math.max(4.4, Math.min(11.5, this.garageDist + e.deltaY * 0.004));
    }
  };

  public dispose(): void {
    this.disposed = true;
    if (this.isTimeoutFrame) clearTimeout(this.frameId);
    else cancelAnimationFrame(this.frameId);

    window.removeEventListener('resize', this.onResize);
    window.removeEventListener('pointermove', this.onPointerMove);
    window.removeEventListener('pointerup', this.onPointerUp);
    this.renderer?.domElement.removeEventListener('pointerdown', this.onPointerDown);
    this.renderer?.domElement.removeEventListener('wheel', this.onWheel);

    this.input.detach();
    this.audio.dispose();
    this.clearAiRacers();
    this.playerRig?.dispose();
    this.garageRig?.dispose();
    this.city?.dispose();
    this.garageFloorTex?.dispose();
    this.smokeTex?.dispose();
    this.dayEnvTex?.dispose();
    this.sunsetEnvTex?.dispose();
    this.nightEnvTex?.dispose();
    this.composer?.dispose();
    this.renderer?.dispose();
  }
}
