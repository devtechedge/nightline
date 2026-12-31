'use client';

import React, { useState } from 'react';
import { Download, Upload, X } from 'lucide-react';
import { useGameStore } from '@/lib/state/gameStore';
import { AssistPreset, DifficultyLevel, QualityProfile, WeatherMode } from '@/lib/game/types';
import { PWAInstallButton } from '@/components/PWAInstallButton';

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
          <div className="flex items-center gap-3">
            <h2 className="font-display text-xl font-bold text-white">Settings</h2>
            <PWAInstallButton />
          </div>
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

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 pt-2 border-t border-slate-800">
            <label className="space-y-1">
              <span className="text-slate-400">Driving Assists (TCS / ABS / Drift)</span>
              <select
                aria-label="Driving Assists"
                value={s.assistPreset ?? 'street'}
                onChange={(e) => updateSettings({ assistPreset: e.target.value as AssistPreset })}
                className="w-full bg-slate-900 border border-slate-700 rounded px-2.5 py-2 text-white"
              >
                <option value="arcade">Arcade (High TCS, ABS &amp; Drift Assist)</option>
                <option value="street">Street (Balanced — Recommended)</option>
                <option value="sim-lite">Sim-Lite (Raw Throttle &amp; Loose Rear)</option>
              </select>
            </label>

            <label className="space-y-1">
              <span className="text-slate-400">Weather &amp; Road Surface</span>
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
                checked={s.dynamicTimeCycle ?? false}
                onChange={(e) => updateSettings({ dynamicTimeCycle: e.target.checked })}
              />
              Dynamic Sun Cycle
            </label>
            <label className="flex items-center gap-2 cursor-pointer text-slate-200">
              <input
                type="checkbox"
                checked={s.showDevDiagnostics}
                onChange={(e) => updateSettings({ showDevDiagnostics: e.target.checked })}
              />
              FPS &amp; Diagnostics
            </label>
          </div>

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
