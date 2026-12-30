'use client';

import React from 'react';
import {
  Aperture,
  Camera,
  Film,
  Flame,
  Layers,
  Map as MapIcon,
  Moon,
  Pause,
  Radio,
  RotateCcw,
  Sun,
  Trophy,
  Volume2,
  VolumeX,
  Wrench,
} from 'lucide-react';
import { HudDensity } from '@/lib/game/types';

interface QuickToolbarProps {
  density: HudDensity;
  radioEnabled: boolean;
  muted: boolean;
  isDay: boolean;
  onPause: () => void;
  onCycleCamera: () => void;
  onReset: () => void;
  onToggleMute: () => void;
  onOpenGarage: () => void;
  onOpenMap: () => void;
  onOpenCareer: () => void;
  onTriggerPursuit: () => void;
  onCycleHudDensity?: () => void;
  onToggleRadio?: () => void;
  onEnterReplay?: () => void;
  onEnterPhotoMode?: () => void;
  onToggleTheme: () => void;
}

export const QuickToolbar = React.memo(function QuickToolbar({
  density,
  radioEnabled,
  muted,
  isDay,
  onPause,
  onCycleCamera,
  onReset,
  onToggleMute,
  onOpenGarage,
  onOpenMap,
  onOpenCareer,
  onTriggerPursuit,
  onCycleHudDensity,
  onToggleRadio,
  onEnterReplay,
  onEnterPhotoMode,
  onToggleTheme,
}: QuickToolbarProps) {
  return (
    <div className="flex flex-wrap sm:flex-nowrap items-center justify-end gap-1 sm:gap-1.5 pointer-events-auto shrink-0 flex-none max-w-full">
      <button
        type="button"
        tabIndex={-1}
        aria-label="Open Garage"
        title="Garage"
        onClick={(e) => {
          e.currentTarget.blur();
          onOpenGarage();
        }}
        className="w-9 h-9 flex items-center justify-center panel-surface rounded text-slate-200 hover:text-cyan-300 cursor-pointer shrink-0"
      >
        <Wrench className="w-4 h-4" />
      </button>
      <button
        type="button"
        tabIndex={-1}
        aria-label="Open World Map"
        title="World Map"
        onClick={(e) => {
          e.currentTarget.blur();
          onOpenMap();
        }}
        className="w-9 h-9 flex items-center justify-center panel-surface rounded text-slate-200 hover:text-cyan-300 cursor-pointer shrink-0"
      >
        <MapIcon className="w-4 h-4" />
      </button>
      <button
        type="button"
        tabIndex={-1}
        aria-label="Open Career"
        title="Career"
        onClick={(e) => {
          e.currentTarget.blur();
          onOpenCareer();
        }}
        className="w-9 h-9 flex items-center justify-center panel-surface rounded text-slate-200 hover:text-amber-300 cursor-pointer shrink-0"
      >
        <Trophy className="w-4 h-4" />
      </button>
      <button
        type="button"
        tabIndex={-1}
        aria-label="Trigger Police Chase"
        title="Start Heat Pursuit"
        onClick={(e) => {
          e.currentTarget.blur();
          onTriggerPursuit();
        }}
        className="w-9 h-9 flex items-center justify-center panel-surface rounded text-rose-300 hover:text-rose-200 cursor-pointer shrink-0"
      >
        <Flame className="w-4 h-4" />
      </button>
      {onCycleHudDensity && (
        <button
          type="button"
          tabIndex={-1}
          aria-label={`HUD Density: ${density}`}
          title={`HUD Density (${density})`}
          onClick={(e) => {
            e.currentTarget.blur();
            onCycleHudDensity();
          }}
          className={`w-9 h-9 hidden sm:flex items-center justify-center panel-surface rounded cursor-pointer shrink-0 ${
            density === 'telemetry' ? 'text-cyan-300 border-cyan-400/50' : 'text-slate-200 hover:text-cyan-300'
          }`}
        >
          <Layers className="w-4 h-4" />
        </button>
      )}
      {onToggleRadio && (
        <button
          type="button"
          tabIndex={-1}
          aria-label={radioEnabled ? 'Disable Radio [N]' : 'Enable Radio [N]'}
          title="Synthwave Radio (N)"
          onClick={(e) => {
            e.currentTarget.blur();
            onToggleRadio();
          }}
          className={`w-9 h-9 hidden sm:flex items-center justify-center panel-surface rounded cursor-pointer shrink-0 ${
            radioEnabled ? 'text-fuchsia-300' : 'text-slate-500 hover:text-slate-200'
          }`}
        >
          <Radio className="w-4 h-4" />
        </button>
      )}
      {onEnterReplay && (
        <button
          type="button"
          tabIndex={-1}
          aria-label="Open Replay Theater"
          title="Replay Theater"
          onClick={(e) => {
            e.currentTarget.blur();
            onEnterReplay();
          }}
          className="w-9 h-9 hidden sm:flex items-center justify-center panel-surface rounded text-slate-200 hover:text-amber-300 cursor-pointer shrink-0"
        >
          <Film className="w-4 h-4" />
        </button>
      )}
      {onEnterPhotoMode && (
        <button
          type="button"
          tabIndex={-1}
          aria-label="Open Photo Mode [U]"
          title="Photo Mode (U)"
          onClick={(e) => {
            e.currentTarget.blur();
            onEnterPhotoMode();
          }}
          className="w-9 h-9 hidden sm:flex items-center justify-center panel-surface rounded text-slate-200 hover:text-cyan-300 cursor-pointer shrink-0"
        >
          <Aperture className="w-4 h-4" />
        </button>
      )}
      <button
        type="button"
        tabIndex={-1}
        aria-label="Change Camera [C]"
        title="Camera (C)"
        onClick={(e) => {
          e.currentTarget.blur();
          onCycleCamera();
        }}
        className="w-9 h-9 hidden sm:flex items-center justify-center panel-surface rounded text-slate-200 hover:text-cyan-300 cursor-pointer shrink-0"
      >
        <Camera className="w-4 h-4" />
      </button>
      <button
        type="button"
        tabIndex={-1}
        aria-label="Reset Vehicle [R]"
        title="Reset Vehicle (R)"
        onClick={(e) => {
          e.currentTarget.blur();
          onReset();
        }}
        className="w-9 h-9 hidden sm:flex items-center justify-center panel-surface rounded text-slate-200 hover:text-amber-300 cursor-pointer shrink-0"
      >
        <RotateCcw className="w-4 h-4" />
      </button>
      <button
        type="button"
        tabIndex={-1}
        aria-label={muted ? 'Unmute Audio [M]' : 'Mute Audio [M]'}
        title="Mute (M)"
        onClick={(e) => {
          e.currentTarget.blur();
          onToggleMute();
        }}
        className="w-9 h-9 flex items-center justify-center panel-surface rounded text-slate-200 hover:text-cyan-300 cursor-pointer shrink-0"
      >
        {muted ? <VolumeX className="w-4 h-4 text-rose-400" /> : <Volume2 className="w-4 h-4" />}
      </button>
      <button
        type="button"
        tabIndex={-1}
        aria-label="Pause Game [P]"
        title="Pause (P)"
        onClick={(e) => {
          e.currentTarget.blur();
          onPause();
        }}
        className="w-9 h-9 flex items-center justify-center panel-surface rounded text-slate-200 hover:text-cyan-300 cursor-pointer shrink-0"
      >
        <Pause className="w-4 h-4" />
      </button>
      <button
        type="button"
        tabIndex={-1}
        data-theme-toggle="true"
        aria-label={isDay ? 'Switch to dark mode' : 'Switch to light mode'}
        title={isDay ? 'Switch to dark mode (Night)' : 'Switch to light mode (Sunny Day)'}
        onClick={(e) => {
          e.currentTarget.blur();
          onToggleTheme();
        }}
        className="relative w-9 h-9 flex items-center justify-center panel-surface rounded hover:border-cyan-400/50 cursor-pointer shrink-0 overflow-hidden"
      >
        <span className="nl-theme-icon" data-active={isDay ? 'true' : 'false'}>
          <Moon className="w-4 h-4 text-slate-200" />
        </span>
        <span className="nl-theme-icon" data-active={isDay ? 'false' : 'true'}>
          <Sun className="w-4 h-4 text-amber-300" />
        </span>
      </button>
    </div>
  );
});
