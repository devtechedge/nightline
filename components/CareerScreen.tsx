'use client';

import React from 'react';
import { X, Sun, Moon, Trophy, Lock, CheckCircle2 } from 'lucide-react';
import { CAREER_WEEKS, RACE_EVENTS, RIVALS } from '@/lib/data/events';
import { useGameStore } from '@/lib/state/gameStore';

interface CareerScreenProps {
  onClose: () => void;
  onStartEvent: (eventId: string) => void;
}

export function CareerScreen({ onClose, onStartEvent }: CareerScreenProps) {
  const save = useGameStore((s) => s.save);
  const setTimeOfDay = useGameStore((s) => s.setTimeOfDay);
  const currentWeek = save.career.week;

  return (
    <div className="fixed inset-0 z-30 bg-[#050811]/94 flex items-center justify-center p-4 sm:p-6">
      <div className="panel-surface-strong rounded-lg w-full max-w-5xl max-h-[90vh] flex flex-col overflow-hidden">
        <div className="flex flex-wrap items-center justify-between gap-3 px-5 py-4 border-b border-slate-800">
          <div>
            <h2 className="font-display text-2xl font-bold text-white tracking-wide flex items-center gap-2">
              <Trophy className="w-5 h-5 text-amber-400" />
              Four-Week Street Campaign
            </h2>
            <p className="text-xs text-slate-400">
              Week {currentWeek} of 4 · ${save.cash.toLocaleString()} Cash · {save.reputation} Rep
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
          {/* Weekly Progression Grid */}
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {CAREER_WEEKS.map((wk) => {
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

                  <div className="space-y-1.5">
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
