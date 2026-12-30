'use client';

import React from 'react';
import { Wind } from 'lucide-react';

interface DriftComboMeterProps {
  isDrifting: boolean;
  driftCurrent: number;
  driftMultiplier: number;
  driftTotal: number;
  driftAngleDeg: number;
  activeEventIsDrift: boolean;
  drafting: number;
  tirePuncture: boolean;
}

export const DriftComboMeter = React.memo(function DriftComboMeter({
  isDrifting,
  driftCurrent,
  driftMultiplier,
  driftTotal,
  driftAngleDeg,
  activeEventIsDrift,
  drafting,
  tirePuncture,
}: DriftComboMeterProps) {
  return (
    <>
      {(isDrifting || driftCurrent > 0 || activeEventIsDrift) && (
        <div className="panel-surface rounded px-4 py-1.5 text-center border-fuchsia-400/40">
          <div className="font-display text-xl font-bold text-fuchsia-300 tabular-nums leading-tight">
            {driftCurrent > 0 ? `+${driftCurrent.toLocaleString()} ×${driftMultiplier}` : driftTotal.toLocaleString()}
          </div>
          <div className="text-[10px] text-slate-300 tracking-wider font-mono-num">
            {isDrifting ? `DRIFT ${Math.round(driftAngleDeg)}°` : 'BANKED DRIFT SCORE'}
          </div>
        </div>
      )}

      {drafting > 0.2 && (
        <div className="panel-surface rounded px-3 py-1 border-cyan-400/50 text-cyan-200 text-[11px] font-mono-num font-bold flex items-center gap-1.5">
          <Wind className="w-3.5 h-3.5 text-cyan-300" />
          SLIPSTREAM {Math.round(drafting * 100)}%
        </div>
      )}

      {tirePuncture && (
        <div className="panel-surface rounded px-3 py-1 border-rose-500/60 text-rose-300 text-[11px] font-mono-num font-bold">
          TIRE PUNCTURED - FIND REPAIR
        </div>
      )}
    </>
  );
});
