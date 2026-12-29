'use client';

import React, { useState } from 'react';
import { X, Download, Upload, Award, User, Trophy } from 'lucide-react';
import { useGameStore } from '@/lib/state/gameStore';
import { getEventById } from '@/lib/data/events';
import { ACHIEVEMENTS } from '@/lib/data/achievements';
import { DifficultyLevel, QualityProfile, WeatherMode } from '@/lib/game/types';

export function BriefingModal({
  onCancel,
  onStart,
}: {
  onCancel: () => void;
  onStart: (eventId: string) => void;
}) {
  const selectedEventId = useGameStore((s) => s.selectedEventId);
  const save = useGameStore((s) => s.save);
  const ev = selectedEventId ? getEventById(selectedEventId) : null;
  if (!ev) return null;

  return (
    <div className="fixed inset-0 z-30 bg-[#050811]/84 flex items-center justify-center p-4">
      <div className="panel-surface-strong rounded-lg w-full max-w-lg p-6 space-y-5">
        <div className="flex items-start justify-between gap-4">
          <div>
            <div className="text-xs font-semibold uppercase tracking-widest text-cyan-300">
              {ev.type.replace('-', ' ')} · Class {ev.recommendedClass}
            </div>
            <h2 className="font-display text-2xl font-bold text-white mt-1">{ev.name}</h2>
          </div>
          <button
            type="button"
            aria-label="Close Briefing"
            onClick={onCancel}
            className="p-2 rounded bg-slate-900 text-slate-300 hover:text-white cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <p className="text-sm text-slate-300">{ev.description}</p>

        <div className="grid grid-cols-3 gap-3 text-center">
          <div className="bg-slate-900/80 border border-slate-800 rounded p-3">
            <div className="text-[10px] text-slate-400">PURSE</div>
            <div className="font-display text-lg font-bold text-emerald-300 tabular-nums">
              ${ev.rewardCash.toLocaleString()}
            </div>
          </div>
          <div className="bg-slate-900/80 border border-slate-800 rounded p-3">
            <div className="text-[10px] text-slate-400">REPUTATION</div>
            <div className="font-display text-lg font-bold text-amber-300 tabular-nums">+{ev.rewardRep}</div>
          </div>
          <div className="bg-slate-900/80 border border-slate-800 rounded p-3">
            <div className="text-[10px] text-slate-400">ENTRY</div>
            <div className="font-display text-lg font-bold text-white tabular-nums">
              {ev.entryFee > 0 ? `$${ev.entryFee.toLocaleString()}` : 'Free'}
            </div>
          </div>
        </div>

        {ev.bikeAllowedOnly && save.selectedVehicleId !== 'vortex-r9' && (
          <div className="text-xs text-amber-300 bg-amber-500/10 border border-amber-500/30 rounded p-2.5">
            Recommended: Equip the Vortex R-9 motorcycle in the Garage for maximum agility on this run.
          </div>
        )}

        <div className="flex gap-3 pt-1">
          <button
            type="button"
            onClick={() => onStart(ev.id)}
            className="flex-1 py-2.5 bg-cyan-400 text-slate-950 font-display font-bold uppercase tracking-wider rounded hover:bg-cyan-300 cursor-pointer"
          >
            Start Event
          </button>
          <button
            type="button"
            onClick={onCancel}
            className="px-5 py-2.5 bg-slate-800 text-slate-200 font-semibold rounded hover:bg-slate-700 cursor-pointer"
          >
            Cancel
          </button>
        </div>
      </div>
    </div>
  );
}

export function PauseModal({
  onResume,
  onRestart,
  onGarage,
  onSettings,
  onTitle,
  onAbortEvent,
  inEvent,
}: {
  onResume: () => void;
  onRestart: () => void;
  onGarage: () => void;
  onSettings: () => void;
  onTitle: () => void;
  onAbortEvent: () => void;
  inEvent: boolean;
}) {
  return (
    <div className="fixed inset-0 z-30 bg-[#050811]/82 flex items-center justify-center p-4">
      <div className="panel-surface-strong rounded-lg w-full max-w-sm p-6 space-y-4">
        <h2 className="font-display text-2xl font-bold text-white text-center tracking-wider">PAUSED</h2>
        <div className="flex flex-col gap-2">
          <button
            type="button"
            onClick={onResume}
            className="w-full py-2.5 bg-cyan-400 text-slate-950 font-display font-bold uppercase tracking-wider rounded hover:bg-cyan-300 cursor-pointer"
          >
            Resume
          </button>
          <button
            type="button"
            onClick={onRestart}
            className="w-full py-2 bg-slate-800 text-slate-100 font-semibold rounded hover:bg-slate-700 cursor-pointer text-sm"
          >
            Reset Vehicle
          </button>
          {inEvent && (
            <button
              type="button"
              onClick={onAbortEvent}
              className="w-full py-2 bg-rose-500/20 text-rose-300 border border-rose-500/40 font-semibold rounded hover:bg-rose-500/30 cursor-pointer text-sm"
            >
              Exit Event to Free Roam
            </button>
          )}
          <button
            type="button"
            onClick={onGarage}
            className="w-full py-2 bg-slate-800 text-slate-100 font-semibold rounded hover:bg-slate-700 cursor-pointer text-sm"
          >
            Garage
          </button>
          <button
            type="button"
            onClick={onSettings}
            className="w-full py-2 bg-slate-800 text-slate-100 font-semibold rounded hover:bg-slate-700 cursor-pointer text-sm"
          >
            Settings
          </button>
          <button
            type="button"
            onClick={onTitle}
            className="w-full py-2 bg-slate-900 text-slate-300 border border-slate-800 font-semibold rounded hover:text-white cursor-pointer text-sm"
          >
            Main Title
          </button>
        </div>
      </div>
    </div>
  );
}

export function ResultsModal({
  onContinue,
  onRetry,
}: {
  onContinue: () => void;
  onRetry: (eventId: string) => void;
}) {
  const result = useGameStore((s) => s.lastResult);
  if (!result) return null;

  return (
    <div className="fixed inset-0 z-30 bg-[#050811]/88 flex items-center justify-center p-4">
      <div className="panel-surface-strong rounded-lg w-full max-w-lg p-6 space-y-5">
        <div className="text-center space-y-1">
          <div className="text-xs font-semibold uppercase tracking-widest text-slate-400">
            {result.eventName} · {result.eventType.replace('-', ' ')}
          </div>
          <h2
            className={`font-display text-3xl font-bold tracking-wide ${
              result.busted ? 'text-rose-400' : result.won ? 'text-cyan-300' : 'text-amber-300'
            }`}
          >
            {result.busted ? 'BUSTED' : result.won ? 'VICTORY' : `FINISHED P${result.position}`}
          </h2>
        </div>

        <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5 text-center font-mono-num">
          <div className="bg-slate-900/80 border border-slate-800 rounded p-2.5">
            <div className="text-[10px] text-slate-400">TIME</div>
            <div className="text-sm font-bold text-white">{result.finishTimeSec.toFixed(2)}s</div>
          </div>
          <div className="bg-slate-900/80 border border-slate-800 rounded p-2.5">
            <div className="text-[10px] text-slate-400">PAYOUT</div>
            <div className="text-sm font-bold text-emerald-300">
              +${(result.cashEarned + result.bonusCash - result.penaltyCash).toLocaleString()}
            </div>
          </div>
          <div className="bg-slate-900/80 border border-slate-800 rounded p-2.5">
            <div className="text-[10px] text-slate-400">REP</div>
            <div className="text-sm font-bold text-amber-300">+{result.repEarned}</div>
          </div>
          <div className="bg-slate-900/80 border border-slate-800 rounded p-2.5">
            <div className="text-[10px] text-slate-400">TOP SPD</div>
            <div className="text-sm font-bold text-cyan-300">{result.topSpeedKmh} km/h</div>
          </div>
        </div>

        {(result.driftScore > 0 || result.reactionTimeMs != null) && (
          <div className="flex flex-wrap gap-3 justify-center text-xs font-mono-num text-slate-300">
            {result.driftScore > 0 && <span>Drift Score: {result.driftScore.toLocaleString()}</span>}
            {result.reactionTimeMs != null && <span>Reaction: {result.reactionTimeMs}ms</span>}
          </div>
        )}

        {(result.notes.length > 0 || result.newUnlocks.length > 0) && (
          <div className="bg-slate-900/60 border border-slate-800 rounded p-3 space-y-1 text-xs">
            {result.notes.map((n, i) => (
              <div key={i} className="text-slate-300">{n}</div>
            ))}
            {result.newUnlocks.map((u, i) => (
              <div key={`u-${i}`} className="text-cyan-300 font-semibold">Unlocked: {u}</div>
            ))}
          </div>
        )}

        <div className="flex gap-3">
          <button
            type="button"
            data-start="true"
            onClick={onContinue}
            className="flex-1 py-2.5 bg-cyan-400 text-slate-950 font-display font-bold uppercase tracking-wider rounded hover:bg-cyan-300 cursor-pointer"
          >
            Back to Vesper City
          </button>
          <button
            type="button"
            onClick={() => onRetry(result.eventId)}
            className="px-5 py-2.5 bg-slate-800 text-slate-100 font-semibold rounded hover:bg-slate-700 cursor-pointer"
          >
            Retry
          </button>
        </div>
      </div>
    </div>
  );
}

export function SettingsModal({ onClose }: { onClose: () => void }) {
  const save = useGameStore((s) => s.save);
  const updateSettings = useGameStore((s) => s.updateSettings);
  const exportSave = useGameStore((s) => s.exportSave);
  const importSave = useGameStore((s) => s.importSave);
  const resetSave = useGameStore((s) => s.resetSave);
  const [importText, setImportText] = useState('');
  const [statusMsg, setStatusMsg] = useState('');
  const s = save.settings;

  const handleExport = () => {
    const json = exportSave();
    const blob = new Blob([json], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'nightline-vesper-save.json';
    a.click();
    URL.revokeObjectURL(url);
    setStatusMsg('Save exported to JSON file.');
  };

  return (
    <div className="fixed inset-0 z-30 bg-[#050811]/90 flex items-center justify-center p-4">
      <div className="panel-surface-strong rounded-lg w-full max-w-2xl max-h-[90vh] flex flex-col overflow-hidden">
        <div className="flex items-center justify-between px-5 py-3.5 border-b border-slate-800">
          <h2 className="font-display text-xl font-bold text-white">Settings</h2>
          <button
            type="button"
            aria-label="Close Settings"
            onClick={onClose}
            className="p-2 rounded bg-slate-900 text-slate-300 hover:text-white cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="flex-1 overflow-y-auto nl-scroll p-5 space-y-5 text-xs">
          {/* Audio */}
          <div className="space-y-2.5">
            <h3 className="font-display text-sm font-bold text-cyan-300 uppercase tracking-wider">Audio</h3>
            {(
              [
                ['masterVolume', 'Master Volume'],
                ['engineVolume', 'Engine Synth'],
                ['effectsVolume', 'Effects & Sirens'],
                ['musicVolume', 'Ambient Pulse'],
              ] as const
            ).map(([key, label]) => (
              <label key={key} className="flex items-center justify-between gap-4">
                <span className="text-slate-300">{label}</span>
                <div className="flex items-center gap-3 w-52">
                  <input
                    type="range"
                    min={0}
                    max={1}
                    step={0.05}
                    value={s[key]}
                    onChange={(e) => updateSettings({ [key]: Number(e.target.value) })}
                    className="flex-1 nl-range"
                  />
                  <span className="font-mono-num text-white w-9 text-right">{Math.round(s[key] * 100)}%</span>
                </div>
              </label>
            ))}
          </div>

          {/* Gameplay & Weather */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 pt-2 border-t border-slate-800">
            <label className="space-y-1">
              <span className="text-slate-400">Weather & Road Surface</span>
              <select
                value={s.weather}
                onChange={(e) => updateSettings({ weather: e.target.value as WeatherMode })}
                className="w-full bg-slate-900 border border-slate-700 rounded px-2.5 py-2 text-white"
              >
                <option value="day">Sunny Day (Default)</option>
                <option value="sunset">Sunset Horizon</option>
                <option value="clear-night">Clear Night</option>
                <option value="light-rain">Light Rain (Reduced Grip)</option>
                <option value="heavy-rain">Heavy Rain (Wet Drift)</option>
              </select>
            </label>

            <label className="space-y-1">
              <span className="text-slate-400">AI Difficulty</span>
              <select
                value={s.difficulty}
                onChange={(e) => updateSettings({ difficulty: e.target.value as DifficultyLevel })}
                className="w-full bg-slate-900 border border-slate-700 rounded px-2.5 py-2 text-white"
              >
                <option value="rookie">Rookie</option>
                <option value="street">Street</option>
                <option value="apex">Apex</option>
              </select>
            </label>

            <label className="space-y-1">
              <span className="text-slate-400">Quality Profile</span>
              <select
                value={s.quality}
                onChange={(e) => updateSettings({ quality: e.target.value as QualityProfile })}
                className="w-full bg-slate-900 border border-slate-700 rounded px-2.5 py-2 text-white"
              >
                <option value="high">High</option>
                <option value="balanced">Balanced</option>
                <option value="performance">Performance</option>
              </select>
            </label>

            <label className="space-y-1">
              <span className="text-slate-400">Speed Units</span>
              <select
                value={s.speedUnit}
                onChange={(e) => updateSettings({ speedUnit: e.target.value as 'kmh' | 'mph' })}
                className="w-full bg-slate-900 border border-slate-700 rounded px-2.5 py-2 text-white"
              >
                <option value="kmh">KM/H</option>
                <option value="mph">MPH</option>
              </select>
            </label>
            <label className="space-y-1">
              <span className="text-slate-400">HUD Density</span>
              <select
                value={s.hudDensity ?? 'standard'}
                onChange={(e) =>
                  updateSettings({ hudDensity: e.target.value as 'minimal' | 'standard' | 'telemetry' })
                }
                className="w-full bg-slate-900 border border-slate-700 rounded px-2.5 py-2 text-white"
              >
                <option value="minimal">Minimal</option>
                <option value="standard">Standard</option>
                <option value="telemetry">Full Telemetry</option>
              </select>
            </label>
          </div>

          {/* Toggles */}
          <div className="flex flex-wrap gap-3 pt-2 border-t border-slate-800">
            <label className="flex items-center gap-2 cursor-pointer text-slate-200">
              <input
                type="checkbox"
                checked={s.manualTransmission}
                onChange={(e) => updateSettings({ manualTransmission: e.target.checked })}
              />
              Manual Shifting (Q / Z)
            </label>
            <label className="flex items-center gap-2 cursor-pointer text-slate-200">
              <input
                type="checkbox"
                checked={s.showMinimap}
                onChange={(e) => updateSettings({ showMinimap: e.target.checked })}
              />
              Show Minimap
            </label>
            <label className="flex items-center gap-2 cursor-pointer text-slate-200">
              <input
                type="checkbox"
                checked={s.rubberBanding ?? true}
                onChange={(e) => updateSettings({ rubberBanding: e.target.checked })}
              />
              Fair AI Rubber-Banding
            </label>
            <label className="flex items-center gap-2 cursor-pointer text-slate-200">
              <input
                type="checkbox"
                checked={s.radioEnabled ?? true}
                onChange={(e) => updateSettings({ radioEnabled: e.target.checked })}
              />
              Synthwave Radio (N)
            </label>
            <label className="flex items-center gap-2 cursor-pointer text-slate-200">
              <input
                type="checkbox"
                checked={s.aiRadioEnabled ?? false}
                onChange={(e) => updateSettings({ aiRadioEnabled: e.target.checked })}
              />
              Spotter Radio Callouts
            </label>
            <label className="flex items-center gap-2 cursor-pointer text-slate-200">
              <input
                type="checkbox"
                checked={s.showDevDiagnostics}
                onChange={(e) => updateSettings({ showDevDiagnostics: e.target.checked })}
              />
              FPS & Diagnostics
            </label>
          </div>

          {/* Save Export / Import */}
          <div className="space-y-2.5 pt-2 border-t border-slate-800">
            <h3 className="font-display text-sm font-bold text-cyan-300 uppercase tracking-wider">Save Data</h3>
            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                onClick={handleExport}
                className="flex items-center gap-1.5 px-3 py-1.5 bg-slate-800 rounded text-white hover:bg-slate-700 cursor-pointer"
              >
                <Download className="w-3.5 h-3.5" />
                Export JSON
              </button>
              <button
                type="button"
                onClick={() => {
                  const res = importSave(importText);
                  setStatusMsg(res.ok ? 'Save imported!' : res.error || 'Import failed.');
                }}
                className="flex items-center gap-1.5 px-3 py-1.5 bg-slate-800 rounded text-white hover:bg-slate-700 cursor-pointer"
              >
                <Upload className="w-3.5 h-3.5" />
                Import Paste
              </button>
              <button
                type="button"
                onClick={resetSave}
                className="px-3 py-1.5 bg-rose-500/20 text-rose-300 border border-rose-500/40 rounded hover:bg-rose-500/30 cursor-pointer ml-auto"
              >
                Reset Save
              </button>
            </div>
            <textarea
              value={importText}
              onChange={(e) => setImportText(e.target.value)}
              placeholder="Paste exported save JSON here to restore progress..."
              rows={2}
              className="w-full bg-slate-950 border border-slate-800 rounded p-2 text-slate-200 font-mono text-[11px]"
            />
            {statusMsg && <div className="text-emerald-300">{statusMsg}</div>}
          </div>
        </div>
      </div>
    </div>
  );
}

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
