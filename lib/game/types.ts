export type ScreenId =
  | 'title'
  | 'driving'
  | 'garage'
  | 'map'
  | 'career'
  | 'briefing'
  | 'pause'
  | 'settings'
  | 'results'
  | 'achievements'
  | 'profile';

export type WeatherMode = 'clear-night' | 'light-rain' | 'heavy-rain' | 'sunset' | 'day';
export type QualityProfile = 'high' | 'balanced' | 'performance';
export type DifficultyLevel = 'rookie' | 'street' | 'apex';
export type AssistPreset = 'arcade' | 'street' | 'sim-lite';
export type TimeOfDay = 'day' | 'night';
export type PerformanceClass = 'D' | 'C' | 'B' | 'A' | 'S' | 'S+';

export type VehicleCategory =
  | 'street-tuner'
  | 'light-coupe'
  | 'jdm-coupe'
  | 'muscle'
  | 'grand-tourer'
  | 'supercar'
  | 'hypercar'
  | 'track-car'
  | 'motorcycle';

export type DistrictId =
  | 'downtown'
  | 'harbor'
  | 'neon-quarter'
  | 'meridian-coast'
  | 'crown-heights'
  | 'airport';

export type RaceType =
  | 'circuit'
  | 'sprint'
  | 'time-trial'
  | 'drift'
  | 'drag'
  | 'highway-speed'
  | 'interception'
  | 'stunt'
  | 'rival'
  | 'extraction';

export type RivalPersonality =
  | 'aggressive'
  | 'technical'
  | 'drift'
  | 'speed'
  | 'defensive'
  | 'unpredictable';

export type PoliceState =
  | 'patrol'
  | 'suspicion'
  | 'investigation'
  | 'pursuit'
  | 'intercept'
  | 'search'
  | 'lost'
  | 'cooldown';

export type CameraMode = 'chase' | 'close-chase' | 'hood' | 'cockpit' | 'bumper' | 'replay';

export type ReplayCameraPreset = CameraMode | 'trackside' | 'helicopter' | 'orbit';

export type SurfaceType =
  | 'dry-asphalt'
  | 'wet-tarmac'
  | 'puddle'
  | 'gravel'
  | 'steel-grating'
  | 'airport-concrete'
  | 'rumble-strip';

export type HudDensity = 'minimal' | 'standard' | 'telemetry';

export type PhotoLut = 'none' | 'cinema' | 'cyber' | 'golden' | 'mono';

export type PaintFinish = 'gloss' | 'metallic' | 'pearlescent' | 'matte';

export interface UpgradeLevels {
  engine: number;
  turbo: number;
  ecu: number;
  intake: number;
  exhaust: number;
  gearbox: number;
  suspension: number;
  brakes: number;
  tires: number;
  differential: number;
  nitrous: number;
}

export type UpgradeSlot = keyof UpgradeLevels;

export interface VinylDecal {
  id: string;
  type: 'stripe' | 'triangle' | 'circle' | 'diamond' | 'chevron' | 'text';
  color: string;
  x: number; // -1 to 1 normalized canvas space
  y: number; // -1 to 1 normalized canvas space
  scale: number; // 0.2 to 2.5
  rotation: number; // degrees
  text?: string;
}

export interface VehicleCustomization {
  bodyKit: number; // 0-2
  frontBumper: number; // 0-2
  rearBumper: number; // 0-2
  hood: number; // 0-2
  spoiler: number; // 0-3
  sideSkirts: number; // 0-2
  rims: number; // 0-3
  exhaust: number; // 0-2
  paintColor: string;
  paintAccent: string;
  paintFinish: PaintFinish;
  windowTint: number; // 0.1 - 0.95
  neonColor: string;
  neonEnabled: boolean;
  rideHeight: number; // -0.10 to +0.08
  licensePlate: string;
  decals: VinylDecal[];
}

export interface VehicleGeometrySpec {
  length: number;
  width: number;
  height: number;
  wheelbase: number;
  trackWidth: number;
  wheelRadius: number;
  wheelWidth: number;
  cabinLength: number;
  cabinOffset: number;
  cabinHeight: number;
  hoodSlope: number;
  isBike?: boolean;
  archetype:
    | 'hatch'
    | 'coupe'
    | 'jdm'
    | 'muscle'
    | 'gt'
    | 'supercar'
    | 'hypercar'
    | 'track'
    | 'motorcycle';
}

export interface VehicleHandlingProfile {
  mass: number; // kg
  peakTorque: number; // Nm-like arcade force scaling
  redlineRpm: number;
  idleRpm: number;
  maxSpeedKmh: number;
  gearRatios: number[];
  finalDrive: number;
  gripLateral: number;
  gripBraking: number;
  driftSlipFactor: number;
  oversteerBias: number;
  aeroDrag: number;
  nitrousCapacity: number;
  nitrousPower: number;
  turboBoost: number;
  engineFreqBase: number;
  engineHarmonic: number;
  cylinders: number;
  isElectric?: boolean;
}

export interface VehicleSpec {
  id: string;
  name: string;
  manufacturer: string;
  year: number;
  category: VehicleCategory;
  price: number;
  unlockRep: number;
  unlockNote?: string;
  defaultColor: string;
  defaultAccent: string;
  defaultNeon: string;
  geometry: VehicleGeometrySpec;
  handling: VehicleHandlingProfile;
  description: string;
}

export interface ComputedVehicleStats {
  rating: number; // 100 - 450
  perfClass: PerformanceClass;
  topSpeedKmh: number;
  accelScore: number; // 0 - 100
  gripScore: number; // 0 - 100
  brakingScore: number; // 0 - 100
  handlingScore: number; // 0 - 100
  nitrousScore: number; // 0 - 100
  zeroToHundred: number; // seconds
  effectiveMass: number;
  effectiveTorque: number;
  effectiveGrip: number;
  effectiveBrake: number;
  effectiveDrag: number;
  effectiveNitrousPower: number;
  effectiveNitrousCap: number;
  effectiveTurbo: number;
  shiftTime: number;
}

export interface TuningSettings {
  finalDrive: number; // 0.85..1.18 (shorter accel vs taller top speed)
  suspensionStiffness: number; // 0.7..1.4
  brakeBias: number; // 0.35..0.75 (front bias)
  tirePressure: number; // 0.75..1.25 (lower = grip, higher = drift slip)
  diffLock: number; // 0.2..1.0 (open vs locked drift)
  downforce: number; // 0.0..1.0 (wing drag vs high-speed grip)
  nosBurnRate: number; // 0.7..1.4 (endurance vs punch)
}

export interface OwnedVehicleState {
  vehicleId: string;
  upgrades: UpgradeLevels;
  customization: VehicleCustomization;
  tuning?: TuningSettings;
  wins: number;
  distanceKm: number;
}

export interface Vector2 {
  x: number;
  z: number;
}

export interface DistrictDef {
  id: DistrictId;
  name: string;
  subtitle: string;
  center: Vector2;
  radius: number;
  accentColor: string;
  buildingHeightRange: [number, number];
  density: number;
  style: 'skyscrapers' | 'industrial' | 'neon' | 'coastal' | 'mountain' | 'airport';
  description: string;
}

export interface CoverZoneDef {
  id: string;
  name: string;
  district: DistrictId;
  minX: number;
  maxX: number;
  minZ: number;
  maxZ: number;
  ceilingHeight: number;
}

export interface RivalDef {
  id: string;
  name: string;
  callsign: string;
  vehicleId: string;
  color: string;
  accent: string;
  personality: RivalPersonality;
  weekUnlocked: number;
  bio: string;
  skillRating: number; // 0.68 - 0.99
}

export interface RaceEventDef {
  id: string;
  name: string;
  type: RaceType;
  district: DistrictId;
  week: number;
  timeOfDay: TimeOfDay;
  recommendedClass: PerformanceClass;
  isQualifier?: boolean;
  isChampionship?: boolean;
  laps: number;
  startPos: Vector2;
  startHeading: number; // radians, 0 = +Z or -Z aligned with world
  checkpoints: Vector2[];
  entryFee: number;
  rewardCash: number;
  rewardRep: number;
  heatGain: number;
  targetScore?: number; // drift target
  targetTime?: number; // time trial / stunt / extraction seconds
  targetSpeedKmh?: number; // highway speed trap
  rivalId?: string;
  extractionVehicleId?: string;
  extractionPoint?: Vector2;
  bikeAllowedOnly?: boolean;
  description: string;
}

export interface CareerWeekDef {
  week: number;
  title: string;
  targetCash: number;
  targetRep: number;
  qualifierEventId: string;
  description: string;
}

export interface AchievementDef {
  id: string;
  name: string;
  description: string;
  rewardCash: number;
}

export interface InputState {
  throttle: number; // 0..1
  brake: number; // 0..1
  steer: number; // -1..1
  handbrake: boolean;
  nitrous: boolean;
  shiftUp: boolean;
  shiftDown: boolean;
  cameraCycle: boolean;
  reset: boolean;
  pause: boolean;
  interact: boolean;
  muteToggle: boolean;
  horn?: boolean;
  flashLights?: boolean;
  photoMode?: boolean;
  radioToggle?: boolean;
}

export interface VehiclePhysicsState {
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  vz: number;
  heading: number; // radians (0 faces -Z)
  angularVel: number;
  speedMs: number;
  speedKmh: number;
  rpm: number;
  gear: number; // -1 reverse, 0 neutral, 1..N
  shiftCooldown: number;
  steerAngle: number;
  driftAngleDeg: number;
  isDrifting: boolean;
  driftScoreCurrent: number;
  driftMultiplier: number;
  driftChainTimer: number;
  driftTotalScore: number;
  driftDistanceM: number;
  tireTemp: number; // 0..1 optimal ~0.65
  nitrous: number; // 0..1
  nitrousActive: boolean;
  turboSpool: number; // 0..1
  damage: number; // 0..1
  suspensionRoll: number;
  suspensionPitch: number;
  wheelSpin: number;
  grounded: boolean;
  airTime: number;
  lastLandingImpact: number;
  braking: boolean;
  burnout: boolean;
  distanceTraveledM: number;
  surface?: SurfaceType;
  drafting?: number; // 0..1 slipstream strength
  wheelieAngle?: number; // radians for motorcycle launch/NOS wheelie
  bikeLean?: number; // radians counter-lean for motorcycle
  latG?: number;
  longG?: number;
  slipAngleDeg?: number;
  tirePunctureTimer?: number; // >0 after hitting spike strip
  spinTorque?: number;
  lastImpactIntensity?: number;
  shiftLight?: boolean;
  reversing?: boolean;
  brakeHeat?: number; // 0..1 rotor glow intensity under hard braking
  lastDriftDir?: -1 | 0 | 1;
  driftTransitions?: number; // manji left-right transition counter in current chain
  terrainPitch?: number; // 4-corner terrain slope pitch (radians)
  terrainRoll?: number; // 4-corner terrain camber roll (radians)
  wheelTemps?: [number, number, number, number]; // FL, FR, RL, RR (0..1)
  wheelWear?: [number, number, number, number]; // FL, FR, RL, RR (0..1)
  puncturedSide?: -1 | 0 | 1; // asymmetric pull on spike blowout
  cornerCompression?: [number, number, number, number]; // FL, FR, RL, RR meters (0..0.16)
  cornerLoads?: [number, number, number, number]; // FL, FR, RL, RR normalized Fz (~0.25 each at rest)
  cornerDamage?: { front: number; rear: number; left: number; right: number }; // 0..1 localized crush
  selfAlignTorque?: number; // pneumatic-trail counter-steer feedback (-1..1)
  absActive?: boolean;
  tcsActive?: boolean;
  escActive?: boolean;
  backfirePop?: boolean; // true for frames triggering exhaust overrun crackle/flame
  evBatteryTemp?: number; // 0..1 thermal derate for electric hyper-GT
  alignmentPull?: number; // persistent bent steering pull from front-corner hits (-0.25..0.25)
  radiatorLeak?: number; // 0..1 heat accumulation from heavy front damage
  gearboxGrind?: number; // 0..1 shift harshness from severe rear/underbody damage
  drivetrainLayout?: 'FWD' | 'RWD' | 'AWD';
  activeAeroAngle?: number; // 0..1 wing airbrake deployment angle
}

export interface PoliceUnitState {
  id: string;
  archetype: 'interceptor' | 'enforcer' | 'phantom' | 'chopper';
  x: number;
  z: number;
  vx: number;
  vz: number;
  heading: number;
  speedKmh: number;
  state: PoliceState;
  losTimer: number;
  ramCooldown: number;
  sirenPhase: number;
  disabledTimer?: number;
  pitCooldown?: number;
}

export interface SpikeStripState {
  id: string;
  x: number;
  z: number;
  heading: number;
  width: number;
  active: boolean;
  triggered: boolean;
  ttl: number;
}

export interface PursuitBreakerState {
  id: string;
  x: number;
  z: number;
  blastRadius: number;
  collapsed: boolean;
  respawnTimer: number;
}

export interface PoliceSystemState {
  heatLevel: number; // 0..5
  heatPoints: number; // 0..500
  overallState: PoliceState;
  activeUnits: number;
  cooldownProgress: number; // 0..1
  bustedProgress: number; // 0..1
  escapeProbability: number; // 0..100
  rewardMultiplier: number; // 1..4.5
  pursuitTimer: number;
  pursuitBonusCash: number;
  breakerBonusCash?: number;
  nextUnitId?: number;
  suspicionTimer?: number;
  roadblockActive: boolean;
  lastCallout: string;
  units: PoliceUnitState[];
  escapesCount: number;
  bustsCount: number;
  chopperActive?: boolean;
  chopperX?: number;
  chopperZ?: number;
  chopperHeading?: number;
  spikeStrips?: SpikeStripState[];
  roadblocks?: PoliceRoadblockState[];
}

export interface PoliceRoadblockState {
  id: string;
  x: number;
  z: number;
  heading: number;
  width: number;
  gapOffset: number; // local X offset of smashable plywood/cone gap
  gapWidth: number;
  smashed: boolean;
  active: boolean;
}

export interface OutrunDuelState {
  active: boolean;
  rivalName: string;
  rivalVehicleId: string;
  distanceDeltaM: number; // +300m to win, -300m to lose
  targetDistanceM: number;
  timeElapsed: number;
  rewardCash: number;
  rewardRep: number;
  leading: boolean;
}

export interface DragState {
  phase: 'staging' | 'countdown' | 'launched' | 'finished';
  treeStage: number; // 0..4 (0-2 amber, 3 green, 4 red foul)
  timer: number;
  launchTime: number;
  reactionTimeMs: number | null;
  foulStart: boolean;
  opponentProgress: number;
  playerProgress: number;
  finishTime: number | null;
  opponentFinishTime: number | null;
  tractionLoss: number; // 0..1
  perfectLaunch: boolean;
}

export interface ExtractionState {
  active: boolean;
  phase: 'locate' | 'recover' | 'extract' | 'escaped' | 'failed';
  timeRemaining: number;
  targetVehicleId: string;
  lockupPos: Vector2;
  extractionPos: Vector2;
  recovered: boolean;
  rivalDistanceM: number;
}

export interface RaceResultSnapshot {
  eventId: string;
  eventName: string;
  eventType: RaceType;
  position: number;
  totalRacers: number;
  finishTimeSec: number;
  driftScore: number;
  reactionTimeMs?: number | null;
  topSpeedKmh: number;
  cashEarned: number;
  bonusCash: number;
  penaltyCash: number;
  repEarned: number;
  won: boolean;
  busted?: boolean;
  extractionSuccess?: boolean;
  newUnlocks: string[];
  newAchievements: string[];
  notes: string[];
}

export interface ReplayFrame {
  t: number;
  x: number;
  y: number;
  z: number;
  heading: number;
  pitch: number;
  roll: number;
  steer: number;
  speedKmh: number;
  nitrousActive: boolean;
  braking: boolean;
  wheelSpin: number;
  bikeLean: number;
  wheelieAngle: number;
}

export interface GhostFrame {
  t: number;
  x: number;
  y: number;
  z: number;
  heading: number;
}

export interface ReplayTimelineMarker {
  progress: number; // 0..1
  kind: 'drift' | 'nos' | 'brake';
}

export interface ReplayHudState {
  active: boolean;
  playing: boolean;
  speed: 0.25 | 0.5 | 1 | 2;
  progress: number; // 0..1
  durationSec: number;
  currentSec: number;
  frameCount: number;
  cameraPreset: ReplayCameraPreset;
  markers?: ReplayTimelineMarker[];
}

export interface PhotoModeState {
  active: boolean;
  fov: number;
  dofBlur: number; // 0..10 px
  lut: PhotoLut;
  hideHud: boolean;
}

export interface MinimapBlip {
  x: number;
  z: number;
  type:
    | 'event'
    | 'police'
    | 'rival'
    | 'checkpoint'
    | 'extraction'
    | 'lockup'
    | 'traffic'
    | 'breaker'
    | 'trap'
    | 'repair'
    | 'chopper'
    | 'spike';
  color: string;
  active?: boolean;
}

export interface HudSnapshot {
  speedKmh: number;
  rpm: number;
  redlineRpm: number;
  gear: number;
  nitrous: number;
  nitrousActive: boolean;
  turboSpool: number;
  damage: number;
  tireTemp: number;
  driftAngleDeg: number;
  isDrifting: boolean;
  driftCurrent: number;
  driftMultiplier: number;
  driftTotal: number;
  districtName: string;
  districtAccent: string;
  playerX: number;
  playerZ: number;
  playerHeading: number;
  cameraMode: CameraMode;
  fps: number;
  heatLevel: number;
  policeState: PoliceState;
  policeUnitsNearby: number;
  cooldownProgress: number;
  bustedProgress: number;
  escapeProbability: number;
  rewardMultiplier: number;
  pursuitCallout: string;
  pursuitBonusCash: number;
  activeEventName: string | null;
  activeEventType: RaceType | null;
  countdown: number; // >0 during countdown
  raceTimer: number;
  racePosition: number;
  raceTotal: number;
  lap: number;
  totalLaps: number;
  checkpointIndex: number;
  totalCheckpoints: number;
  distanceToNextM: number;
  nearbyEventId: string | null;
  nearbyEventName: string | null;
  dragState: DragState | null;
  extractionState: ExtractionState | null;
  blips: MinimapBlip[];
  checkpointPath: Vector2[];
  speedTrapPeak: number;
  speedTrapTarget: number;
  surface?: SurfaceType;
  drafting?: number;
  latG?: number;
  longG?: number;
  slipAngleDeg?: number;
  tirePuncture?: boolean;
  shiftLight?: boolean;
  nearMissCount?: number;
  activityCallout?: string | null;
  radioBanner?: string | null;
  chopperActive?: boolean;
  spikeStripWarning?: boolean;
  ghostDeltaMs?: number | null;
  repairFlash?: boolean;
  outrunTargetName?: string | null;
  outrunDuel?: OutrunDuelState | null;
  replayState?: ReplayHudState | null;
  photoMode?: PhotoModeState | null;
  hudDensity?: HudDensity;
}

export interface GameSettings {
  masterVolume: number;
  engineVolume: number;
  effectsVolume: number;
  musicVolume: number;
  muted: boolean;
  quality: QualityProfile;
  weather: WeatherMode;
  difficulty: DifficultyLevel;
  assistPreset?: AssistPreset;
  manualTransmission: boolean;
  speedUnit: 'kmh' | 'mph';
  showMinimap: boolean;
  showDevDiagnostics: boolean;
  mobileControlsMode: 'auto' | 'on' | 'off';
  cameraShakeScale: number;
  hudDensity?: HudDensity;
  rubberBanding?: boolean;
  radioEnabled?: boolean;
  aiRadioEnabled?: boolean;
  dynamicTimeCycle?: boolean;
  keyBindings: Record<
    'throttle' | 'brake' | 'left' | 'right' | 'handbrake' | 'nitrous' | 'camera' | 'reset',
    string
  >;
}

export interface CareerProgress {
  week: number; // 1..4
  timeOfDay: TimeOfDay;
  dayCashEarned: number;
  nightRepEarned: number;
  completedEventIds: string[];
  defeatedRivalIds: string[];
  championshipWon: boolean;
}

export interface PlayerStats {
  totalRaces: number;
  totalWins: number;
  totalDistanceKm: number;
  topSpeedKmh: number;
  bestDriftScore: number;
  bestDragTime: number | null;
  pursuitsEscaped: number;
  timesBusted: number;
  extractionsCompleted: number;
  totalCashEarned: number;
}

export interface WorldProgress {
  clearedTrapIds: string[];
  clearedDriftZoneIds: string[];
  smashedBillboardIds: string[];
  jumpedRampIds: string[];
  discoveredDistrictIds: DistrictId[];
}

export type DailyMedal = 'none' | 'bronze' | 'silver' | 'gold';

export interface DailyChallengeRecord {
  date: string;
  eventId: string;
  medal: DailyMedal;
  bestTimeSec?: number;
  bestScore?: number;
}

export interface DailyChallengeState {
  streak: number;
  bestStreak: number;
  lastCompletedDate: string | null;
  history: Record<string, DailyChallengeRecord>;
}

export interface SaveDataV1 {
  version: 1;
  playerName: string;
  cash: number;
  reputation: number;
  selectedVehicleId: string;
  ownedVehicles: Record<string, OwnedVehicleState>;
  career: CareerProgress;
  achievements: string[];
  stats: PlayerStats;
  settings: GameSettings;
  worldProgress?: WorldProgress;
  dailyChallenge?: DailyChallengeState;
  savedAt: string;
}
