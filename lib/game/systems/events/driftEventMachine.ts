import type { RaceEventDef, Vector2 } from '@/lib/game/types';

export interface DriftEventMachineState {
  checkpointIndex: number;
  lap: number;
  totalLaps: number;
  isLapRace: boolean;
  checkpoints: Vector2[];
  targetScore: number;
  finished: boolean;
}

export interface DriftEventStepOutput {
  state: DriftEventMachineState;
  checkpointAdvanced: boolean;
  lapAdvanced: boolean;
  finished: boolean;
  didMeetTarget: boolean;
}

export function createDriftEventMachine(event: RaceEventDef): DriftEventMachineState {
  return {
    checkpointIndex: 0,
    lap: 1,
    totalLaps: event.laps,
    isLapRace: event.type === 'circuit' || event.type === 'rival',
    checkpoints: event.checkpoints,
    targetScore: event.targetScore ?? 1500,
    finished: false,
  };
}

export function stepDriftEventMachine(
  prev: DriftEventMachineState,
  playerX: number,
  playerZ: number,
  currentTotalDriftScore: number,
  captureRadiusM = 24,
): DriftEventStepOutput {
  if (prev.finished || prev.checkpoints.length === 0) {
    return {
      state: prev,
      checkpointAdvanced: false,
      lapAdvanced: false,
      finished: prev.finished,
      didMeetTarget: currentTotalDriftScore >= prev.targetScore,
    };
  }

  const cp = prev.checkpoints[prev.checkpointIndex % prev.checkpoints.length];
  if (Math.hypot(playerX - cp.x, playerZ - cp.z) >= captureRadiusM) {
    return {
      state: prev,
      checkpointAdvanced: false,
      lapAdvanced: false,
      finished: false,
      didMeetTarget: currentTotalDriftScore >= prev.targetScore,
    };
  }

  const nextCp = prev.checkpointIndex + 1;
  if (nextCp >= prev.checkpoints.length) {
    if (prev.isLapRace && prev.lap < prev.totalLaps) {
      return {
        state: { ...prev, checkpointIndex: 0, lap: prev.lap + 1 },
        checkpointAdvanced: true,
        lapAdvanced: true,
        finished: false,
        didMeetTarget: currentTotalDriftScore >= prev.targetScore,
      };
    }
    return {
      state: { ...prev, checkpointIndex: nextCp, finished: true },
      checkpointAdvanced: true,
      lapAdvanced: false,
      finished: true,
      didMeetTarget: currentTotalDriftScore >= prev.targetScore,
    };
  }

  return {
    state: { ...prev, checkpointIndex: nextCp },
    checkpointAdvanced: true,
    lapAdvanced: false,
    finished: false,
    didMeetTarget: currentTotalDriftScore >= prev.targetScore,
  };
}
