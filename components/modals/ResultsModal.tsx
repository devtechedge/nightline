'use client';

import React from 'react';
import { useGameStore } from '@/lib/state/gameStore';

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
