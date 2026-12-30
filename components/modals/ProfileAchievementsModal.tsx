'use client';

import React from 'react';
import { Award, Trophy, User, X } from 'lucide-react';
import { useGameStore } from '@/lib/state/gameStore';
import { ACHIEVEMENTS } from '@/lib/data/achievements';

export function ProfileAchievementsModal({
  mode,
  onClose,
  onSwitchMode,
}: {
  mode: 'profile' | 'achievements';
  onClose: () => void;
  onSwitchMode: (m: 'profile' | 'achievements') => void;
}) {
  const save = useGameStore((s) => s.save);
  const setPlayerName = useGameStore((s) => s.setPlayerName);

  return (
    <div className="fixed inset-0 z-30 bg-[#050811]/90 flex items-center justify-center p-4">
      <div className="panel-surface-strong rounded-lg w-full max-w-2xl max-h-[88vh] flex flex-col overflow-hidden">
        <div className="flex items-center justify-between px-5 py-3.5 border-b border-slate-800">
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => onSwitchMode('profile')}
              className={`flex items-center gap-1.5 px-3 py-1.5 rounded text-xs font-semibold cursor-pointer ${
                mode === 'profile' ? 'bg-cyan-400 text-slate-950' : 'bg-slate-900 text-slate-300'
              }`}
            >
              <User className="w-3.5 h-3.5" />
              Driver Profile
            </button>
            <button
              type="button"
              onClick={() => onSwitchMode('achievements')}
              className={`flex items-center gap-1.5 px-3 py-1.5 rounded text-xs font-semibold cursor-pointer ${
                mode === 'achievements' ? 'bg-amber-400 text-slate-950' : 'bg-slate-900 text-slate-300'
              }`}
            >
              <Award className="w-3.5 h-3.5" />
              Achievements ({save.achievements.length}/{ACHIEVEMENTS.length})
            </button>
          </div>
          <button
            type="button"
            aria-label="Close"
            onClick={onClose}
            className="p-2 rounded bg-slate-900 text-slate-300 hover:text-white cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="flex-1 overflow-y-auto nl-scroll p-5">
          {mode === 'profile' ? (
            <div className="space-y-4">
              <label className="block space-y-1">
                <span className="text-xs text-slate-400">Callsign / Driver Name</span>
                <input
                  type="text"
                  value={save.playerName}
                  onChange={(e) => setPlayerName(e.target.value)}
                  className="w-full max-w-xs bg-slate-900 border border-slate-700 rounded px-3 py-2 text-sm text-white font-semibold"
                />
              </label>

              <div className="grid grid-cols-2 sm:grid-cols-3 gap-3 font-mono-num">
                {[
                  ['Cash Balance', `$${save.cash.toLocaleString()}`],
                  ['Reputation', `${save.reputation} REP`],
                  ['Campaign Week', `Week ${save.career.week} / 4`],
                  ['Races / Wins', `${save.stats.totalRaces} / ${save.stats.totalWins}`],
                  ['Top Speed', `${save.stats.topSpeedKmh} km/h`],
                  ['Best Drift', save.stats.bestDriftScore.toLocaleString()],
                  ['Pursuits Escaped', String(save.stats.pursuitsEscaped)],
                  ['Extractions Done', String(save.stats.extractionsCompleted)],
                  ['Distance Driven', `${save.stats.totalDistanceKm.toFixed(1)} km`],
                ].map(([label, val]) => (
                  <div key={label} className="bg-slate-900/70 border border-slate-800 rounded p-3">
                    <div className="text-[10px] text-slate-400 uppercase">{label}</div>
                    <div className="font-display text-lg font-bold text-white mt-0.5">{val}</div>
                  </div>
                ))}
              </div>
            </div>
          ) : (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
              {ACHIEVEMENTS.map((a) => {
                const earned = save.achievements.includes(a.id);
                return (
                  <div
                    key={a.id}
                    className={`rounded p-3 border flex items-start gap-2.5 ${
                      earned ? 'bg-slate-900/80 border-amber-400/50' : 'bg-slate-950/50 border-slate-800 opacity-60'
                    }`}
                  >
                    <Trophy className={`w-4 h-4 shrink-0 mt-0.5 ${earned ? 'text-amber-400' : 'text-slate-600'}`} />
                    <div className="min-w-0">
                      <div className="text-xs font-bold text-white">{a.name}</div>
                      <div className="text-[11px] text-slate-400">{a.description}</div>
                      <div className="text-[10px] font-mono-num text-emerald-300 mt-0.5">
                        Reward: ${a.rewardCash.toLocaleString()} {earned ? '· Claimed' : ''}
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
