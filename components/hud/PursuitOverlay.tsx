'use client';

import React from 'react';
import { ShieldAlert, AlertTriangle } from 'lucide-react';
import { PoliceState } from '@/lib/game/types';

interface PursuitOverlayProps {
  heatLevel: number;
  policeState: PoliceState;
  rewardMultiplier: number;
  chopperActive: boolean;
  pursuitCallout: string;
  policeUnitsNearby: number;
  escapeProbability: number;
  pursuitBonusCash: number;
  cooldownProgress: number;
  bustedProgress: number;
  spikeStripWarning: boolean;
}

export const PursuitOverlay = React.memo(function PursuitOverlay({
  heatLevel,
  policeState,
  rewardMultiplier,
  chopperActive,
  pursuitCallout,
  policeUnitsNearby,
  escapeProbability,
  pursuitBonusCash,
  cooldownProgress,
  bustedProgress,
  spikeStripWarning,
}: PursuitOverlayProps) {
  if (heatLevel <= 0 && !spikeStripWarning) return null;

  return (
    <>
      {heatLevel > 0 && (
        <div className="panel-surface rounded px-4 py-2 border-rose-500/50 text-center space-y-1 min-w-[260px]">
          <div className="flex items-center justify-center gap-2 text-xs font-display font-bold tracking-wider text-rose-400">
            <ShieldAlert className="w-4 h-4" />
            HEAT {heatLevel} · {policeState.toUpperCase()} · {rewardMultiplier}x
            {chopperActive && (
              <span className="ml-1 px-1.5 py-0.5 rounded bg-rose-500/25 text-rose-200 text-[9px] tracking-widest">
                AIR
              </span>
            )}
          </div>
          <div className="text-[11px] text-slate-200">{pursuitCallout}</div>
          <div className="flex items-center gap-2 text-[10px] font-mono-num text-slate-300 justify-center">
            <span>Units: {policeUnitsNearby}</span>
            <span>·</span>
            <span>Escape: {escapeProbability}%</span>
            <span>·</span>
            <span className="text-emerald-300">+${pursuitBonusCash.toLocaleString()}</span>
          </div>
          {cooldownProgress > 0 && (
            <div className="w-full h-1.5 bg-slate-800 rounded overflow-hidden">
              <div
                className="h-full bg-cyan-400 transition-all"
                style={{ width: `${Math.round(cooldownProgress * 100)}%` }}
              />
            </div>
          )}
          {bustedProgress > 0 && (
            <div className="w-full h-1.5 bg-slate-800 rounded overflow-hidden">
              <div
                className="h-full bg-rose-500 transition-all"
                style={{ width: `${Math.round(bustedProgress * 100)}%` }}
              />
            </div>
          )}
        </div>
      )}

      {spikeStripWarning && (
        <div className="panel-surface rounded px-3.5 py-1.5 border-rose-500 text-rose-300 text-xs font-display font-bold tracking-wider flex items-center gap-1.5 animate-pulse">
          <AlertTriangle className="w-4 h-4" />
          SPIKE STRIP AHEAD
        </div>
      )}
    </>
  );
});
