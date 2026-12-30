import type { ExtractionState, RaceEventDef } from '@/lib/game/types';

export interface ExtractionStepOutput {
  state: ExtractionState;
  justRecovered: boolean;
  finished: boolean;
  success: boolean;
}

export function createExtractionState(event: RaceEventDef): ExtractionState {
  const lockup = event.checkpoints[0] ?? { x: -480, z: 480 };
  const extract = event.extractionPoint ?? { x: 480, z: -480 };
  return {
    active: true,
    phase: 'locate',
    timeRemaining: event.targetTime ?? 110,
    targetVehicleId: event.extractionVehicleId ?? 'solstice-h9',
    lockupPos: lockup,
    extractionPos: extract,
    recovered: false,
    rivalDistanceM: Math.round(Math.hypot(event.startPos.x - lockup.x, event.startPos.z - lockup.z)),
  };
}

export function stepExtractionState(
  prev: ExtractionState,
  dt: number,
  playerX: number,
  playerZ: number,
): ExtractionStepOutput {
  if (!prev.active) {
    return {
      state: prev,
      justRecovered: false,
      finished: prev.phase === 'escaped' || prev.phase === 'failed',
      success: prev.phase === 'escaped',
    };
  }

  const timeRemaining = Math.max(0, prev.timeRemaining - dt);
  const distLock = Math.hypot(playerX - prev.lockupPos.x, playerZ - prev.lockupPos.z);
  const distExt = Math.hypot(playerX - prev.extractionPos.x, playerZ - prev.extractionPos.z);

  if (!prev.recovered && distLock < 18) {
    return {
      state: {
        ...prev,
        timeRemaining,
        recovered: true,
        phase: 'extract',
        rivalDistanceM: Math.round(distExt),
      },
      justRecovered: true,
      finished: false,
      success: false,
    };
  }

  if (prev.recovered && distExt < 22) {
    return {
      state: {
        ...prev,
        timeRemaining,
        phase: 'escaped',
        active: false,
        rivalDistanceM: Math.round(distExt),
      },
      justRecovered: false,
      finished: true,
      success: true,
    };
  }

  if (timeRemaining <= 0) {
    return {
      state: {
        ...prev,
        timeRemaining: 0,
        phase: 'failed',
        active: false,
        rivalDistanceM: Math.round(prev.recovered ? distExt : distLock),
      },
      justRecovered: false,
      finished: true,
      success: false,
    };
  }

  return {
    state: {
      ...prev,
      timeRemaining,
      rivalDistanceM: Math.round(prev.recovered ? distExt : distLock),
    },
    justRecovered: false,
    finished: false,
    success: false,
  };
}
