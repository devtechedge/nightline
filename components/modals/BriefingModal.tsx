'use client';

import React from 'react';
import { X } from 'lucide-react';
import { useGameStore } from '@/lib/state/gameStore';
import { getEventById } from '@/lib/data/events';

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
