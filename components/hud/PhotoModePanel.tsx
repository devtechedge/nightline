'use client';

import React, { useState } from 'react';
import { Aperture, Download, Eye, EyeOff, Stamp, X } from 'lucide-react';
import { PhotoModeState } from '@/lib/game/types';
import { PHOTO_LUTS } from '@/components/hud/hudUtils';

interface PhotoModePanelProps {
  photoMode: PhotoModeState;
  onPhotoParams?: (partial: Partial<PhotoModeState>) => void;
  onCapturePhoto?: (watermark: boolean) => void;
  onExitPhotoMode?: () => void;
}

export const PhotoModePanel = React.memo(function PhotoModePanel({
  photoMode,
  onPhotoParams,
  onCapturePhoto,
  onExitPhotoMode,
}: PhotoModePanelProps) {
  const [watermark, setWatermark] = useState(true);

  return (
    <div className="pointer-events-auto mx-auto w-full max-w-2xl panel-surface-strong rounded-lg p-3.5 space-y-2.5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2 text-xs font-display font-bold tracking-wider text-cyan-300">
          <Aperture className="w-4 h-4" />
          PHOTO MODE
          <span className="text-[10px] font-mono-num text-slate-400 font-normal">
            Drag to orbit · Scroll to zoom
          </span>
        </div>
        <div className="flex items-center gap-1.5">
          <button
            type="button"
            onClick={() => setWatermark((w) => !w)}
            aria-pressed={watermark}
            className={`px-2.5 py-1 rounded text-[11px] flex items-center gap-1 cursor-pointer ${
              watermark
                ? 'bg-cyan-400/20 text-cyan-200 border border-cyan-400/40'
                : 'bg-slate-800 text-slate-400 hover:text-white'
            }`}
          >
            <Stamp className="w-3.5 h-3.5" />
            Watermark
          </button>
          <button
            type="button"
            onClick={() => onPhotoParams?.({ hideHud: !photoMode.hideHud })}
            className="px-2.5 py-1 rounded text-[11px] bg-slate-800 text-slate-200 hover:text-white flex items-center gap-1 cursor-pointer"
          >
            {photoMode.hideHud ? <Eye className="w-3.5 h-3.5" /> : <EyeOff className="w-3.5 h-3.5" />}
            {photoMode.hideHud ? 'Show' : 'Hide'}
          </button>
          <button
            type="button"
            onClick={() => onCapturePhoto?.(watermark)}
            className="px-3 py-1 rounded text-[11px] font-semibold bg-cyan-400 text-slate-950 hover:bg-cyan-300 flex items-center gap-1 cursor-pointer"
          >
            <Download className="w-3.5 h-3.5" />
            Export PNG
          </button>
          <button
            type="button"
            onClick={() => onExitPhotoMode?.()}
            className="px-2.5 py-1 rounded text-[11px] bg-slate-800 text-slate-200 hover:text-rose-300 flex items-center gap-1 cursor-pointer"
          >
            <X className="w-3.5 h-3.5" />
            Exit
          </button>
        </div>
      </div>
      {!photoMode.hideHud && (
        <div className="flex flex-wrap items-center gap-4 text-[11px]">
          <label className="flex items-center gap-2 text-slate-300">
            FOV
            <input
              type="range"
              min={24}
              max={92}
              step={1}
              value={Math.round(photoMode.fov)}
              onChange={(e) => onPhotoParams?.({ fov: Number(e.target.value) })}
              className="w-24 nl-range"
            />
            <span className="font-mono-num text-white w-8">{Math.round(photoMode.fov)}°</span>
          </label>
          <label className="flex items-center gap-2 text-slate-300">
            DoF
            <input
              type="range"
              min={0}
              max={8}
              step={0.5}
              value={photoMode.dofBlur}
              onChange={(e) => onPhotoParams?.({ dofBlur: Number(e.target.value) })}
              className="w-20 nl-range"
            />
            <span className="font-mono-num text-white w-8">{photoMode.dofBlur.toFixed(1)}</span>
          </label>
          <div className="flex items-center gap-1 ml-auto">
            {PHOTO_LUTS.map((l) => (
              <button
                key={l.id}
                type="button"
                onClick={() => onPhotoParams?.({ lut: l.id })}
                className={`px-2 py-0.5 rounded text-[10px] font-semibold cursor-pointer ${
                  photoMode.lut === l.id
                    ? 'bg-cyan-400 text-slate-950'
                    : 'bg-slate-800 text-slate-300 hover:text-white'
                }`}
              >
                {l.label}
              </button>
            ))}
          </div>
        </div>
      )}
    </div>
  );
});
