import { RaceEventDef, RaceResultSnapshot, SaveDataV1 } from '@/lib/game/types';
import { ACHIEVEMENTS } from '@/lib/data/achievements';
import { VEHICLES } from '@/lib/data/vehicles';
import {
  evaluateDailyMedal,
  getDailyChallenge,
  getTodayDateKey,
  updateDailyChallengeState,
} from '@/lib/game/dailyChallenge';

export interface RaceCompletionInput {
  event: RaceEventDef;
  position: number;
  totalRacers: number;
  finishTimeSec: number;
  driftScore: number;
  reactionTimeMs?: number | null;
  topSpeedKmh: number;
  heatLevelAtFinish: number;
  busted?: boolean;
  extractionSuccess?: boolean;
  didMeetTarget?: boolean;
}

export function evaluateRaceResult(save: SaveDataV1, input: RaceCompletionInput): RaceResultSnapshot {
  const { event, position, totalRacers, finishTimeSec, driftScore, reactionTimeMs, topSpeedKmh, heatLevelAtFinish } =
    input;
  const notes: string[] = [];

  let won = false;
  if (input.busted) {
    won = false;
    notes.push('Apprehended by Vesper Pursuit Unit.');
  } else if (event.type === 'drift') {
    won = driftScore >= (event.targetScore ?? 15000);
    notes.push(won ? 'Drift target cleared.' : `Needed ${(event.targetScore ?? 15000).toLocaleString()} drift pts.`);
  } else if (event.type === 'time-trial' || event.type === 'stunt') {
    won = input.didMeetTarget ?? finishTimeSec <= (event.targetTime ?? 60);
  } else if (event.type === 'highway-speed') {
    won = input.didMeetTarget ?? topSpeedKmh >= (event.targetSpeedKmh ?? 240);
  } else if (event.type === 'extraction') {
    won = Boolean(input.extractionSuccess);
    notes.push(won ? 'Cargo secured at Meridian extraction point.' : 'Failed to extract target vehicle before lockdown.');
  } else {
    won = position === 1;
  }

  let placementMult = 0.35;
  if (event.type === 'drift' || event.type === 'time-trial' || event.type === 'highway-speed' || event.type === 'stunt') {
    placementMult = won ? 1.0 : 0.45;
  } else if (event.type === 'extraction') {
    placementMult = won ? 1.0 : 0.15;
  } else {
    if (position === 1) placementMult = 1.0;
    else if (position === 2) placementMult = 0.65;
    else if (position === 3) placementMult = 0.45;
    else placementMult = 0.25;
  }

  const cashEarned = input.busted ? 0 : Math.round(event.rewardCash * placementMult);
  let bonusCash = 0;
  let penaltyCash = 0;

  if (!input.busted && heatLevelAtFinish >= 1) {
    bonusCash += Math.round(heatLevelAtFinish * 650);
    notes.push(`Heat ${heatLevelAtFinish} Risk Bonus +$${(heatLevelAtFinish * 650).toLocaleString()}`);
  }
  if (event.type === 'drift' && driftScore > (event.targetScore ?? 15000)) {
    const extra = Math.round((driftScore - (event.targetScore ?? 15000)) * 0.12);
    bonusCash += extra;
    notes.push(`Style Overflow Bonus +$${extra.toLocaleString()}`);
  }
  if (event.type === 'drag' && reactionTimeMs != null && reactionTimeMs >= 0 && reactionTimeMs < 220) {
    bonusCash += 1200;
    notes.push('Quick Launch Reaction Bonus +$1,200');
  }
  if (input.busted) {
    penaltyCash = Math.min(save.cash, Math.max(1000, Math.round(save.cash * 0.1)));
    notes.push(`Impound & Fine Penalty -$${penaltyCash.toLocaleString()}`);
  }

  const repEarned = input.busted ? Math.round(event.rewardRep * 0.15) : Math.round(event.rewardRep * placementMult);
  const projectedRep = save.reputation + repEarned;
  const newUnlocks: string[] = [];

  for (const v of VEHICLES) {
    if (v.unlockRep > save.reputation && v.unlockRep <= projectedRep) {
      newUnlocks.push(`${v.name} available in Dealership`);
    }
  }
  if (won && event.isQualifier && event.week < 4 && save.career.week <= event.week) {
    newUnlocks.push(`Campaign Week ${event.week + 1} Unlocked`);
  }
  if (won && event.isChampionship) {
    newUnlocks.push('Vesper Grand Champion Title');
  }

  const newAchievements: string[] = [];
  const checkAch = (id: string, cond: boolean) => {
    if (cond && !save.achievements.includes(id)) newAchievements.push(id);
  };
  checkAch('first-win', won);
  checkAch('speed-demon', topSpeedKmh >= 260 || save.stats.topSpeedKmh >= 260);
  checkAch('hyper-speed', topSpeedKmh >= 340 || save.stats.topSpeedKmh >= 340);
  checkAch('drift-rookie', driftScore >= 15000);
  checkAch('drift-master', driftScore >= 35000);
  checkAch('drag-ace', event.type === 'drag' && reactionTimeMs != null && reactionTimeMs >= 0 && reactionTimeMs < 220);
  checkAch('extractor', event.type === 'extraction' && won);
  checkAch('week-2', won && event.id === 'wk1-qualifier');
  checkAch('champion', won && Boolean(event.isChampionship));

  return {
    eventId: event.id,
    eventName: event.name,
    eventType: event.type,
    position,
    totalRacers,
    finishTimeSec,
    driftScore,
    reactionTimeMs,
    topSpeedKmh: Math.round(topSpeedKmh),
    cashEarned,
    bonusCash,
    penaltyCash,
    repEarned,
    won,
    busted: input.busted,
    extractionSuccess: input.extractionSuccess,
    newUnlocks,
    newAchievements,
    notes,
  };
}

export function applyRaceResultToSave(save: SaveDataV1, event: RaceEventDef, result: RaceResultSnapshot): SaveDataV1 {
  const achBonus = result.newAchievements.reduce((sum, id) => {
    const def = ACHIEVEMENTS.find((a) => a.id === id);
    return sum + (def?.rewardCash ?? 0);
  }, 0);

  const netCash = Math.max(0, save.cash + result.cashEarned + result.bonusCash + achBonus - result.penaltyCash);
  const owned = save.ownedVehicles[save.selectedVehicleId];
  const updatedOwned = owned
    ? {
        ...save.ownedVehicles,
        [owned.vehicleId]: {
          ...owned,
          wins: owned.wins + (result.won ? 1 : 0),
        },
      }
    : save.ownedVehicles;

  const nextWeek =
    result.won && event.isQualifier && event.week < 4
      ? Math.max(save.career.week, event.week + 1)
      : save.career.week;

  const completed = save.career.completedEventIds.includes(event.id)
    ? save.career.completedEventIds
    : [...save.career.completedEventIds, event.id];

  const defeatedRivals =
    result.won && event.rivalId && !save.career.defeatedRivalIds.includes(event.rivalId)
      ? [...save.career.defeatedRivalIds, event.rivalId]
      : save.career.defeatedRivalIds;

  const todayKey = getTodayDateKey();
  const todayChallenge = getDailyChallenge(todayKey);
  const nextDaily =
    todayChallenge.eventId === event.id
      ? updateDailyChallengeState(
          save.dailyChallenge,
          todayKey,
          event.id,
          evaluateDailyMedal(todayChallenge, result),
          result.finishTimeSec,
          result.driftScore,
        )
      : save.dailyChallenge;

  return {
    ...save,
    cash: netCash,
    reputation: save.reputation + result.repEarned,
    ownedVehicles: updatedOwned,
    achievements: Array.from(new Set([...save.achievements, ...result.newAchievements])),
    dailyChallenge: nextDaily,
    career: {
      ...save.career,
      week: nextWeek,
      dayCashEarned:
        event.timeOfDay === 'day' ? save.career.dayCashEarned + result.cashEarned : save.career.dayCashEarned,
      nightRepEarned:
        event.timeOfDay === 'night' ? save.career.nightRepEarned + result.repEarned : save.career.nightRepEarned,
      completedEventIds: completed,
      defeatedRivalIds: defeatedRivals,
      championshipWon: save.career.championshipWon || (result.won && Boolean(event.isChampionship)),
    },
    stats: {
      ...save.stats,
      totalRaces: save.stats.totalRaces + 1,
      totalWins: save.stats.totalWins + (result.won ? 1 : 0),
      topSpeedKmh: Math.max(save.stats.topSpeedKmh, result.topSpeedKmh),
      bestDriftScore: Math.max(save.stats.bestDriftScore, result.driftScore),
      bestDragTime:
        event.type === 'drag' && result.won
          ? save.stats.bestDragTime == null
            ? result.finishTimeSec
            : Math.min(save.stats.bestDragTime, result.finishTimeSec)
          : save.stats.bestDragTime,
      timesBusted: save.stats.timesBusted + (result.busted ? 1 : 0),
      extractionsCompleted: save.stats.extractionsCompleted + (event.type === 'extraction' && result.won ? 1 : 0),
      totalCashEarned: save.stats.totalCashEarned + result.cashEarned + result.bonusCash + achBonus,
    },
  };
}
