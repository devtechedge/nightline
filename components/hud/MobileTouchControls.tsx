'use client';

import React from 'react';
import { VirtualTouchInput } from '@/lib/game/input';

interface MobileTouchControlsProps {
  onTouchChange: (partial: Partial<VirtualTouchInput>) => void;
}

export const MobileTouchControls = React.memo(function MobileTouchControls({
  onTouchChange,
}: MobileTouchControlsProps) {
  return (
    <div className="fixed inset-x-3 bottom-24 flex items-center justify-between pointer-events-none z-20">
      <div className="flex items-center gap-2 pointer-events-auto">
        <button
          type="button"
          aria-label="Steer Left"
          onPointerDown={() => onTouchChange({ steer: 1 })}
          onPointerUp={() => onTouchChange({ steer: 0 })}
          onPointerCancel={() => onTouchChange({ steer: 0 })}
          onPointerLeave={() => onTouchChange({ steer: 0 })}
          className="w-14 h-14 panel-surface rounded-lg text-lg font-bold text-white active:bg-cyan-500/30"
        >
          ◀
        </button>
        <button
          type="button"
          aria-label="Steer Right"
          onPointerDown={() => onTouchChange({ steer: -1 })}
          onPointerUp={() => onTouchChange({ steer: 0 })}
          onPointerCancel={() => onTouchChange({ steer: 0 })}
          onPointerLeave={() => onTouchChange({ steer: 0 })}
          className="w-14 h-14 panel-surface rounded-lg text-lg font-bold text-white active:bg-cyan-500/30"
        >
          ▶
        </button>
      </div>
      <div className="flex items-center gap-2 pointer-events-auto">
        <button
          type="button"
          aria-label="Handbrake"
          onPointerDown={() => onTouchChange({ handbrake: true })}
          onPointerUp={() => onTouchChange({ handbrake: false })}
          onPointerCancel={() => onTouchChange({ handbrake: false })}
          className="w-12 h-12 panel-surface rounded-lg text-[10px] font-bold text-amber-300"
        >
          DRIFT
        </button>
        <button
          type="button"
          aria-label="Nitrous"
          onPointerDown={() => onTouchChange({ nitrous: true })}
          onPointerUp={() => onTouchChange({ nitrous: false })}
          onPointerCancel={() => onTouchChange({ nitrous: false })}
          className="w-12 h-12 panel-surface rounded-lg text-[10px] font-bold text-fuchsia-300"
        >
          NOS
        </button>
        <button
          type="button"
          aria-label="Brake"
          onPointerDown={() => onTouchChange({ brake: 1 })}
          onPointerUp={() => onTouchChange({ brake: 0 })}
          onPointerCancel={() => onTouchChange({ brake: 0 })}
          className="w-12 h-12 panel-surface rounded-lg text-[10px] font-bold text-rose-300"
        >
          BRK
        </button>
        <button
          type="button"
          aria-label="Accelerate"
          onPointerDown={() => onTouchChange({ throttle: 1 })}
          onPointerUp={() => onTouchChange({ throttle: 0 })}
          onPointerCancel={() => onTouchChange({ throttle: 0 })}
          className="w-14 h-14 bg-cyan-400/90 text-slate-950 rounded-lg text-xs font-bold"
        >
          GAS
        </button>
      </div>
    </div>
  );
});
