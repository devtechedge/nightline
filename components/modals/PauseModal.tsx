'use client';

import React from 'react';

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
