import { RACE_EVENTS } from '@/lib/data/events';
import { createSeededRandom } from '@/lib/game/rng';
import type {
  DailyChallengeState,
  DailyMedal,
  RaceEventDef,
  RaceResultSnapshot,
  WeatherMode,
} from '@/lib/game/types';

export interface DailyChallengeDef {
  date: string;
  eventId: string;
  event: RaceEventDef;
  weather: WeatherMode;
  metric: 'time' | 'score' | 'speed';
  bronzeTarget: number;
  silverTarget: number;
  goldTarget: number;
  bonusCash: number;
  bonusRep: number;
}

const DAILY_WEATHERS: readonly WeatherMode[] = ['day', 'sunset', 'clear-night', 'light-rain', 'heavy-rain'];

function hashDateKey(dateKey: string): number {
  let h = 2166136261;
  for (let i = 0; i < dateKey.length; i += 1) {
    h ^= dateKey.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

export function getTodayDateKey(date = new Date()): string {
  const y = date.getUTCFullYear();
  const m = String(date.getUTCMonth() + 1).padStart(2, '0');
  const d = String(date.getUTCDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function createDefaultDailyChallengeState(): DailyChallengeState {
  return {
    streak: 0,
    bestStreak: 0,
    lastCompletedDate: null,
    history: {},
  };
}

/** Pure deterministic YYYY-MM-DD Daily Challenge generator with Bronze/Silver/Gold medals. */
export function getDailyChallenge(dateKey: string): DailyChallengeDef {
  const rng = createSeededRandom(hashDateKey(dateKey));
  const eligible = RACE_EVENTS.filter((e) => !e.isChampionship && e.type !== 'extraction');
  const pool = eligible.length > 0 ? eligible : RACE_EVENTS;
  const event = pool[Math.floor(rng() * pool.length)];
  const weather = DAILY_WEATHERS[Math.floor(rng() * DAILY_WEATHERS.length)];

  let metric: DailyChallengeDef['metric'] = 'time';
  let bronzeTarget = 75;
  let silverTarget = 62;
  let goldTarget = 52;

  if (event.type === 'drift') {
    metric = 'score';
    const base = event.targetScore ?? 18000;
    bronzeTarget = Math.round(base * 0.85);
    silverTarget = Math.round(base * 1.15);
    goldTarget = Math.round(base * 1.45);
  } else if (event.type === 'highway-speed') {
    metric = 'speed';
    const base = event.targetSpeedKmh ?? 245;
    bronzeTarget = Math.round(base * 0.92);
    silverTarget = Math.round(base * 1.0);
    goldTarget = Math.round(base * 1.1);
  } else {
    const baseTime =
      event.targetTime ??
      Math.max(12, event.checkpoints.length * Math.max(1, event.laps) * (event.type === 'drag' ? 11.5 : 8.2));
    bronzeTarget = Number((baseTime * 1.25).toFixed(1));
    silverTarget = Number((baseTime * 1.05).toFixed(1));
    goldTarget = Number((baseTime * 0.92).toFixed(1));
  }

  return {
    date: dateKey,
    eventId: event.id,
    event,
    weather,
    metric,
    bronzeTarget,
    silverTarget,
    goldTarget,
    bonusCash: Math.round(5000 + rng() * 6000),
    bonusRep: Math.round(250 + rng() * 250),
  };
}

export function medalRank(medal: DailyMedal): number {
  if (medal === 'gold') return 3;
  if (medal === 'silver') return 2;
  if (medal === 'bronze') return 1;
  return 0;
}

export function evaluateDailyMedal(
  challenge: DailyChallengeDef,
  result: Pick<RaceResultSnapshot, 'won' | 'busted' | 'finishTimeSec' | 'driftScore' | 'topSpeedKmh'>,
): DailyMedal {
  if (result.busted) return 'none';
  if (challenge.metric === 'score') {
    if (result.driftScore >= challenge.goldTarget) return 'gold';
    if (result.driftScore >= challenge.silverTarget) return 'silver';
    if (result.driftScore >= challenge.bronzeTarget) return 'bronze';
    return 'none';
  }
  if (challenge.metric === 'speed') {
    if (result.topSpeedKmh >= challenge.goldTarget) return 'gold';
    if (result.topSpeedKmh >= challenge.silverTarget) return 'silver';
    if (result.topSpeedKmh >= challenge.bronzeTarget) return 'bronze';
    return 'none';
  }
  if (!result.won) return 'none';
  if (result.finishTimeSec <= challenge.goldTarget) return 'gold';
  if (result.finishTimeSec <= challenge.silverTarget) return 'silver';
  if (result.finishTimeSec <= challenge.bronzeTarget) return 'bronze';
  return 'bronze';
}

function isPreviousDay(prevDate: string, nextDate: string): boolean {
  const p = Date.parse(`${prevDate}T00:00:00Z`);
  const n = Date.parse(`${nextDate}T00:00:00Z`);
  if (!Number.isFinite(p) || !Number.isFinite(n)) return false;
  return Math.round((n - p) / 86_400_000) === 1;
}

export function updateDailyChallengeState(
  prev: DailyChallengeState | undefined,
  dateKey: string,
  eventId: string,
  medal: DailyMedal,
  finishTimeSec: number,
  driftScore: number,
): DailyChallengeState {
  const base = prev ?? createDefaultDailyChallengeState();
  if (medal === 'none') return base;

  const existing = base.history[dateKey];
  const nextMedal =
    existing && medalRank(existing.medal) > medalRank(medal) ? existing.medal : medal;
  const bestTimeSec =
    existing?.bestTimeSec != null ? Math.min(existing.bestTimeSec, finishTimeSec) : finishTimeSec;
  const bestScore =
    existing?.bestScore != null ? Math.max(existing.bestScore, driftScore) : driftScore;

  let streak = base.streak;
  if (base.lastCompletedDate === dateKey) {
    streak = Math.max(1, base.streak);
  } else if (base.lastCompletedDate && isPreviousDay(base.lastCompletedDate, dateKey)) {
    streak = base.streak + 1;
  } else {
    streak = 1;
  }

  return {
    streak,
    bestStreak: Math.max(base.bestStreak, streak),
    lastCompletedDate: dateKey,
    history: {
      ...base.history,
      [dateKey]: { date: dateKey, eventId, medal: nextMedal, bestTimeSec, bestScore },
    },
  };
}
