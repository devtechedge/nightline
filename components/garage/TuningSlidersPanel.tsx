'use client';

import React from 'react';
import { RotateCcw } from 'lucide-react';
import { DEFAULT_TUNING, normalizeTuning } from '@/lib/data/upgrades';
import type { TuningSettings } from '@/lib/game/types';

interface TuningSlidersPanelProps {
  tuning?: Partial<TuningSettings>;
  onChange: (partial: Partial<TuningSettings>) => void;
}

const SLIDERS: Array<{
  key: keyof TuningSettings;
  label: string;
  left: string;
  right: string;
  min: number;
  max: number;
  step: number;
  fmt: (v: number) => string;
}> = [
  { key: 'finalDrive', label: 'Final Drive', left: 'Top Spd', right: 'Accel', min: 0.85, max: 1.18, step: 0.01, fmt: (v) => `${v.toFixed(2)}x` },
  { key: 'suspensionStiffness', label: 'Suspension', left: 'Soft', right: 'Track', min: 0.7, max: 1.4, step: 0.05, fmt: (v) => `${Math.round(v * 100)}%` },
  { key: 'brakeBias', label: 'Brake Bias', left: 'Rear', right: 'Front', min: 0.35, max: 0.75, step: 0.01, fmt: (v) => `${Math.round(v * 100)}% F` },
  { key: 'tirePressure', label: 'Tire Pressure', left: 'Grip', right: 'Drift', min: 0.75, max: 1.25, step: 0.02, fmt: (v) => `${(v * 32).toFixed(0)} PSI` },
  { key: 'diffLock', label: 'Diff Lock', left: 'Open', right: 'Locked', min: 0.2, max: 1.0, step: 0.05, fmt: (v) => `${Math.round(v * 100)}%` },
  { key: 'downforce', label: 'Wing Downforce', left: 'Speed', right: 'Grip', min: 0.0, max: 1.0, step: 0.05, fmt: (v) => `${Math.round(v * 100)}%` },
  { key: 'nosBurnRate', label: 'NOS Burn Rate', left: 'Long', right: 'Punch', min: 0.7, max: 1.4, step: 0.05, fmt: (v) => `${v.toFixed(2)}x` },
];

export const TuningSlidersPanel = React.memo(function TuningSlidersPanel({
  tuning,
  onChange,
}: TuningSlidersPanelProps) {
  const active = normalizeTuning(tuning);

  return (
    <div className="rounded bg-slate-900/75 border border-slate-800 p-2.5 space-y-2">
      <div className="flex items-center justify-between">
        <span className="text-[10px] font-display font-bold tracking-wider text-cyan-300 uppercase">
          Live Dyno Tuning
        </span>
        <button
          type="button"
          onClick={() => onChange({ ...DEFAULT_TUNING })}
          className="text-[10px] text-slate-400 hover:text-white flex items-center gap-1 cursor-pointer"
        >
          <RotateCcw className="w-3 h-3" />
          Reset
        </button>
      </div>
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-x-4 gap-y-2">
        {SLIDERS.map((s) => (
          <label key={s.key} className="space-y-0.5 text-[10px]">
            <div className="flex items-center justify-between">
              <span className="text-slate-300 font-medium">{s.label}</span>
              <span className="font-mono-num text-cyan-200">{s.fmt(active[s.key])}</span>
            </div>
            <input
              type="range"
              min={s.min}
              max={s.max}
              step={s.step}
              value={active[s.key]}
              onChange={(e) => onChange({ [s.key]: Number(e.target.value) })}
              className="w-full nl-range"
            />
            <div className="flex justify-between text-[9px] text-slate-500">
              <span>{s.left}</span>
              <span>{s.right}</span>
            </div>
          </label>
        ))}
      </div>
    </div>
  );
});
