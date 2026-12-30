import { getDistrictAt } from '@/lib/data/districts';
import type { EventSystem } from '@/lib/game/systems/EventSystem';
import type { GhostSystem } from '@/lib/game/systems/GhostSystem';
import type { PursuitDirector } from '@/lib/game/systems/PursuitDirector';
import type { ReplayRecorder } from '@/lib/game/systems/ReplayRecorder';
import type { WorldActivitySystem } from '@/lib/game/systems/WorldActivitySystem';
import type {
  CameraMode,
  HudDensity,
  HudSnapshot,
  MinimapBlip,
  PhotoModeState,
  RaceEventDef,
  VehiclePhysicsState,
  VehicleSpec,
} from '@/lib/game/types';

export interface HudBuildContext {
  physics: VehiclePhysicsState;
  activeSpec: VehicleSpec;
  cameraMode: CameraMode;
  fps: number;
  nearbyEvent: RaceEventDef | null;
  nearMissCount: number;
  activityCallout: string | null;
  radioBanner: string | null;
  photoState: PhotoModeState;
  hudDensity: HudDensity;
  activitySys: WorldActivitySystem;
  pursuitDir: PursuitDirector;
  eventSys: EventSystem;
  ghostSys: GhostSystem;
  replaySys: ReplayRecorder;
}

export function buildHudSnapshot(ctx: HudBuildContext): HudSnapshot {
  const {
    physics,
    activeSpec,
    cameraMode,
    fps,
    nearbyEvent,
    nearMissCount,
    activityCallout,
    radioBanner,
    photoState,
    hudDensity,
    activitySys,
    pursuitDir,
    eventSys,
    ghostSys,
    replaySys,
  } = ctx;

  const dist = getDistrictAt(physics.x, physics.z);
  const blips: MinimapBlip[] = [];
  activitySys.appendMinimapBlips(blips, Boolean(eventSys.activeEvent), pursuitDir.state.heatLevel);
  pursuitDir.appendMinimapBlips(blips);
  eventSys.appendMinimapBlips(blips);
  const { position, nextDist } = eventSys.getRaceStanding(physics);
  const ev = eventSys.activeEvent;
  const pol = pursuitDir.state;

  return {
    speedKmh: physics.speedKmh,
    rpm: physics.rpm,
    redlineRpm: activeSpec.handling.redlineRpm,
    gear: physics.gear,
    nitrous: physics.nitrous,
    nitrousActive: physics.nitrousActive,
    turboSpool: physics.turboSpool,
    damage: physics.damage,
    tireTemp: physics.tireTemp,
    driftAngleDeg: physics.driftAngleDeg,
    isDrifting: physics.isDrifting,
    driftCurrent: Math.round(physics.driftScoreCurrent),
    driftMultiplier: physics.driftMultiplier,
    driftTotal: physics.driftTotalScore,
    districtName: dist.name,
    districtAccent: dist.accentColor,
    playerX: physics.x,
    playerZ: physics.z,
    playerHeading: physics.heading,
    cameraMode,
    fps,
    heatLevel: pol.heatLevel,
    policeState: pol.overallState,
    policeUnitsNearby: pol.activeUnits,
    cooldownProgress: pol.cooldownProgress,
    bustedProgress: pol.bustedProgress,
    escapeProbability: pol.escapeProbability,
    rewardMultiplier: pol.rewardMultiplier,
    pursuitCallout: pol.lastCallout,
    pursuitBonusCash: pol.pursuitBonusCash,
    activeEventName: ev?.name ?? null,
    activeEventType: ev?.type ?? null,
    countdown: eventSys.eventCountdown,
    raceTimer: eventSys.raceTimer,
    racePosition: position,
    raceTotal: eventSys.aiRacers.length + 1,
    lap: eventSys.playerLap,
    totalLaps: ev?.laps ?? 1,
    checkpointIndex: eventSys.playerCheckpoint,
    totalCheckpoints: ev?.checkpoints.length ?? 0,
    distanceToNextM: Math.round(nextDist),
    nearbyEventId: nearbyEvent?.id ?? null,
    nearbyEventName: nearbyEvent?.name ?? null,
    dragState: eventSys.dragState ? { ...eventSys.dragState } : null,
    extractionState: eventSys.extractionState ? { ...eventSys.extractionState } : null,
    blips,
    checkpointPath: ev?.checkpoints ?? [],
    speedTrapPeak: Math.round(eventSys.racePeakSpeed),
    speedTrapTarget: ev?.targetSpeedKmh ?? 0,
    surface: physics.surface,
    drafting: physics.drafting,
    latG: physics.latG,
    longG: physics.longG,
    slipAngleDeg: physics.slipAngleDeg,
    tirePuncture: (physics.tirePunctureTimer ?? 0) > 0,
    shiftLight: physics.shiftLight,
    nearMissCount,
    activityCallout,
    radioBanner,
    chopperActive: pol.chopperActive,
    spikeStripWarning: pursuitDir.spikeWarning,
    ghostDeltaMs: ghostSys.deltaMs,
    repairFlash: activitySys.repairFlashTimer > 0,
    outrunTargetName: activitySys.outrunTargetName,
    outrunDuel: activitySys.outrunDuel ? { ...activitySys.outrunDuel } : null,
    replayState: replaySys.getHudState(),
    photoMode: photoState.active ? { ...photoState } : null,
    hudDensity,
  };
}
