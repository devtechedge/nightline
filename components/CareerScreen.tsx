'use client';

import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Calendar,
  CheckCircle2,
  Download,
  Flame,
  Ghost,
  Lock,
  Moon,
  Sun,
  Trash2,
  Trophy,
  Upload,
  X,
} from 'lucide-react';
import { CAREER_WEEKS, getEventById, RACE_EVENTS, RIVALS } from '@/lib/data/events';
import { getVehicleSpec } from '@/lib/data/vehicles';
import { getDailyChallenge, getTodayDateKey } from '@/lib/game/dailyChallenge';
import { deleteGhostRun, listGhostRuns, type StoredGhostRun } from '@/lib/game/idb';
import { exportGhostRunJson, importGhostRunJson } from '@/lib/game/systems/GhostSystem';
import { useGameStore } from '@/lib/state/gameStore';

interface CareerScreenProps {
  onClose: () => void;
  onStartEvent: (eventId: string) => void;
}

const MEDAL_STYLES: Record<string, string> = {
  gold: 'bg-amber-400 text-slate-950',
  silver: 'bg-slate-300 text-slate-950',
  bronze: 'bg-orange-600 text-white',
  none: 'bg-slate-800 text-slate-400',
};

export function CareerScreen({ onClose, onStartEvent }: CareerScreenProps) {
  const save = useGameStore((s) => s.save);
  const setTimeOfDay = useGameStore((s) => s.setTimeOfDay);
  const showToast = useGameStore((s) => s.showToast);
  const currentWeek = save.career.week;

  const [weekFilter, setWeekFilter] = useState<'all' | 1 | 2 | 3 | 4>('all');
  const [ghosts, setGhosts] = useState<StoredGhostRun[]>([]);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const todayKey = useMemo(() => getTodayDateKey(), []);
  const daily = useMemo(() => getDailyChallenge(todayKey), [todayKey]);
  const dailyState = save.dailyChallenge;
  const todayRecord = dailyState?.history[todayKey];

  useEffect(() => {
    let mounted = true;
    listGhostRuns()
      .then((runs) => {
        if (mounted) setGhosts(runs);
      })
      .catch(() => {});
    return () => {
      mounted = false;
    };
  }, []);

  const refreshGhosts = () => {
    listGhostRuns()
      .then(setGhosts)
      .catch(() => {});
  };

  const handleExportGhost = async (eventId: string) => {
    const json = await exportGhostRunJson(eventId);
    if (!json) return;
    const blob = new Blob([json], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `nightline-ghost-${eventId}.json`;
    a.click();
    window.setTimeout(() => URL.revokeObjectURL(url), 1000);
    showToast('Ghost JSON exported.', 'emerald');
  };

  const handleImportGhost = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const text = await file.text();
      const res = await importGhostRunJson(text);
      if (!res.ok) {
        showToast(res.error, 'rose');
      } else {
        refreshGhosts();
        showToast(`Imported ghost for ${getEventById(res.run.eventId)?.name ?? res.run.eventId}`, 'emerald');
      }
    } catch {
      showToast('Failed to read ghost JSON file.', 'rose');
    } finally {
      e.target.value = '';
    }
  };

  const handleDeleteGhost = async (eventId: string) => {
    await deleteGhostRun(eventId);
    refreshGhosts();
    showToast('Ghost removed from library.', 'amber');
  };

  const completedCount = save.career.completedEventIds.filter((id) =>
    RACE_EVENTS.some((ev) => ev.id === id),
  ).length;
  const visibleWeeks = weekFilter === 'all' ? CAREER_WEEKS : CAREER_WEEKS.filter((w) => w.week === weekFilter);

  const unitLabel = daily.metric === 'score' ? 'pts' : daily.metric === 'speed' ? 'km/h' : 's';

  return (
    <div className="fixed inset-0 z-30 bg-[#050811]/94 flex items-center justify-center p-4 sm:p-6">
      <div className="panel-surface-strong rounded-lg w-full max-w-5xl max-h-[90vh] flex flex-col overflow-hidden">
        <div className="flex flex-wrap items-center justify-between gap-3 px-5 py-4 border-b border-slate-800">
          <div>
            <h2 className="font-display text-2xl font-bold text-white tracking-wide flex items-center gap-2">
              <Trophy className="w-5 h-5 text-amber-400" />
              Vesper Street Campaign
            </h2>
            <p className="text-xs text-slate-400">
              Week {currentWeek} of 4 · {completedCount}/{RACE_EVENTS.length} Events Cleared · ${save.cash.toLocaleString()} Cash · {save.reputation} Rep
            </p>
          </div>
          <div className="flex items-center gap-2">
            <div className="flex items-center bg-slate-900 rounded p-1 border border-slate-800">
              <button
                type="button"
                onClick={() => setTimeOfDay('day')}
                className={`flex items-center gap-1.5 px-3 py-1.5 rounded text-xs font-semibold cursor-pointer ${
                  save.career.timeOfDay === 'day' ? 'bg-amber-400 text-slate-950' : 'text-slate-300'
                }`}
              >
                <Sun className="w-3.5 h-3.5" />
                Day
              </button>
              <button
                type="button"
                onClick={() => setTimeOfDay('night')}
                className={`flex items-center gap-1.5 px-3 py-1.5 rounded text-xs font-semibold cursor-pointer ${
                  save.career.timeOfDay === 'night' ? 'bg-cyan-400 text-slate-950' : 'text-slate-300'
                }`}
              >
                <Moon className="w-3.5 h-3.5" />
                Night
              </button>
            </div>
            <button
              type="button"
              aria-label="Close Career"
              onClick={onClose}
              className="p-2 rounded bg-slate-900 text-slate-300 hover:text-white cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        <div className="flex-1 overflow-y-auto nl-scroll p-5 space-y-6">
          {/* Daily Challenge Banner */}
          <div className="rounded-lg p-4 bg-slate-900/70 border border-cyan-500/40 flex flex-col md:flex-row items-start md:items-center justify-between gap-4">
            <div className="space-y-1">
              <div className="flex flex-wrap items-center gap-2 text-xs font-display font-bold tracking-wider text-cyan-300">
                <Calendar className="w-4 h-4" />
                DAILY CHALLENGE · {todayKey}
                <span className={`px-2 py-0.5 rounded text-[10px] uppercase ${MEDAL_STYLES[todayRecord?.medal ?? 'none']}`}>
                  {todayRecord?.medal && todayRecord.medal !== 'none' ? `${todayRecord.medal} medal` : 'unclaimed'}
                </span>
              </div>
              <div className="text-base font-display font-bold text-white">{daily.event.name}</div>
              <div className="text-[11px] font-mono-num text-slate-300">
                Weather: <span className="capitalize text-cyan-200">{daily.weather.replace('-', ' ')}</span> ·
                Bronze {daily.bronzeTarget}{unitLabel} · Silver {daily.silverTarget}{unitLabel} · Gold {daily.goldTarget}{unitLabel}
              </div>
            </div>
            <div className="flex items-center gap-3 shrink-0">
              <div className="text-right font-mono-num">
                <div className="text-xs font-bold text-amber-300 flex items-center justify-end gap-1">
                  <Flame className="w-3.5 h-3.5" />
                  Streak {dailyState?.streak ?? 0}d
                </div>
                <div className="text-[10px] text-slate-400">Best {dailyState?.bestStreak ?? 0}d</div>
              </div>
              <button
                type="button"
                onClick={() => onStartEvent(daily.eventId)}
                className="px-4 py-2 rounded bg-cyan-400 text-slate-950 font-semibold text-xs hover:bg-cyan-300 cursor-pointer"
              >
                Race Daily
              </button>
            </div>
          </div>

          {/* Week Filter */}
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-1.5" role="tablist" aria-label="Filter career week">
              {(['all', 1, 2, 3, 4] as const).map((w) => (
                <button
                  key={String(w)}
                  type="button"
                  onClick={() => setWeekFilter(w)}
                  className={`px-3 py-1 rounded text-xs font-semibold cursor-pointer ${
                    weekFilter === w
                      ? 'bg-amber-400 text-slate-950'
                      : 'bg-slate-900 text-slate-300 hover:text-white border border-slate-800'
                  }`}
                >
                  {w === 'all' ? `All (${RACE_EVENTS.length})` : `Week ${w}`}
                </button>
              ))}
            </div>
          </div>

          {/* Weekly Progression Grid */}
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {visibleWeeks.map((wk) => {
              const unlocked = wk.week <= currentWeek;
              const events = RACE_EVENTS.filter((e) => e.week === wk.week);
              return (
                <div
                  key={wk.week}
                  className={`rounded-lg p-4 border space-y-3 ${
                    unlocked ? 'bg-slate-900/70 border-slate-700' : 'bg-slate-950/50 border-slate-800/70 opacity-70'
                  }`}
                >
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <div className="font-display text-base font-bold text-white flex items-center gap-2">
                        {unlocked ? null : <Lock className="w-3.5 h-3.5 text-slate-500" />}
                        {wk.title}
                      </div>
                      <p className="text-xs text-slate-400 mt-0.5">{wk.description}</p>
                    </div>
                    <span className="text-[11px] font-mono-num text-amber-300 whitespace-nowrap">
                      {wk.targetRep} Rep
                    </span>
                  </div>

                  <div className="space-y-1.5 max-h-72 overflow-y-auto nl-scroll pr-1">
                    {events.map((ev) => {
                      const done = save.career.completedEventIds.includes(ev.id);
                      return (
                        <div
                          key={ev.id}
                          className="flex items-center justify-between gap-2 px-3 py-2 rounded bg-slate-950/70 border border-slate-800/80"
                        >
                          <div className="min-w-0 flex items-center gap-2">
                            {done && <CheckCircle2 className="w-3.5 h-3.5 text-emerald-400 shrink-0" />}
                            <div className="min-w-0">
                              <div className="text-xs font-semibold text-white truncate">
                                {ev.name} {ev.isQualifier ? '★' : ''}
                              </div>
                              <div className="text-[10px] text-slate-400 capitalize">
                                {ev.type.replace('-', ' ')} · Class {ev.recommendedClass} · ${ev.rewardCash.toLocaleString()}
                              </div>
                            </div>
                          </div>
                          <button
                            type="button"
                            disabled={!unlocked}
                            onClick={() => onStartEvent(ev.id)}
                            className={`px-3 py-1 rounded text-[11px] font-semibold cursor-pointer ${
                              unlocked
                                ? ev.isQualifier
                                  ? 'bg-amber-400 text-slate-950 hover:bg-amber-300'
                                  : 'bg-cyan-400 text-slate-950 hover:bg-cyan-300'
                                : 'bg-slate-800 text-slate-500 cursor-not-allowed'
                            }`}
                          >
                            Race
                          </button>
                        </div>
                      );
                    })}
                  </div>
                </div>
              );
            })}
          </div>

          {/* Ghost Library (IndexedDB + JSON Import/Export) */}
          <div className="space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h3 className="font-display text-lg font-bold text-white flex items-center gap-2">
                <Ghost className="w-4 h-4 text-cyan-400" />
                Personal Best Ghost Library
              </h3>
              <div>
                <input
                  ref={fileInputRef}
                  type="file"
                  accept="application/json,.json"
                  onChange={handleImportGhost}
                  className="hidden"
                />
                <button
                  type="button"
                  onClick={() => fileInputRef.current?.click()}
                  className="px-3 py-1.5 rounded bg-slate-800 hover:bg-slate-700 text-xs font-semibold text-cyan-200 flex items-center gap-1.5 cursor-pointer"
                >
                  <Upload className="w-3.5 h-3.5" />
                  Import Ghost JSON
                </button>
              </div>
            </div>
            {ghosts.length === 0 ? (
              <div className="rounded-lg p-4 bg-slate-900/50 border border-slate-800 text-xs text-slate-400">
                Complete any Time Trial, Drift, or Drag event to automatically store your Personal Best ghost here, or import a shared ghost JSON file.
              </div>
            ) : (
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
                {ghosts.map((g) => (
                  <div
                    key={g.eventId}
                    className="rounded-lg p-3 bg-slate-900/60 border border-slate-800 flex items-center justify-between gap-2"
                  >
                    <div className="min-w-0">
                      <div className="text-xs font-semibold text-white truncate">
                        {getEventById(g.eventId)?.name ?? g.eventId}
                      </div>
                      <div className="text-[10px] font-mono-num text-cyan-300 truncate">
                        {g.timeSec.toFixed(2)}s · {getVehicleSpec(g.vehicleId).name}
                      </div>
                    </div>
                    <div className="flex items-center gap-1 shrink-0">
                      <button
                        type="button"
                        aria-label={`Export ghost for ${g.eventId}`}
                        onClick={() => handleExportGhost(g.eventId)}
                        className="p-1.5 rounded bg-slate-800 text-slate-300 hover:text-cyan-300 cursor-pointer"
                      >
                        <Download className="w-3.5 h-3.5" />
                      </button>
                      <button
                        type="button"
                        aria-label={`Delete ghost for ${g.eventId}`}
                        onClick={() => handleDeleteGhost(g.eventId)}
                        className="p-1.5 rounded bg-slate-800 text-rose-400 hover:text-rose-300 cursor-pointer"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>

          {/* Rival Roster */}
          <div className="space-y-3">
            <h3 className="font-display text-lg font-bold text-white">Vesper City Rivals</h3>
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
              {RIVALS.map((rv) => {
                const defeated = save.career.defeatedRivalIds.includes(rv.id);
                return (
                  <div
                    key={rv.id}
                    className="rounded-lg p-3.5 bg-slate-900/60 border border-slate-800 space-y-1.5"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-display text-sm font-bold text-white">
                        {rv.name} &ldquo;{rv.callsign}&rdquo;
                      </span>
                      <span
                        className={`text-[10px] font-semibold uppercase ${
                          defeated ? 'text-emerald-400' : 'text-amber-300'
                        }`}
                      >
                        {defeated ? 'Defeated' : `Wk ${rv.weekUnlocked}`}
                      </span>
                    </div>
                    <div className="text-[11px] text-cyan-300 capitalize">Style: {rv.personality}</div>
                    <p className="text-xs text-slate-400">{rv.bio}</p>
                  </div>
                );
              })}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
