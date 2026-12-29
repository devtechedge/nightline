'use client';

import React from 'react';
import {
  Camera,
  Volume2,
  VolumeX,
  Pause,
  RotateCcw,
  Wrench,
  Map as MapIcon,
  Trophy,
  Flame,
  ShieldAlert,
  Sun,
  Moon,
  Layers,
  Radio,
  Film,
  Aperture,
  Play,
  Download,
  X,
  Eye,
  EyeOff,
  Wind,
  AlertTriangle,
} from 'lucide-react';
import { CameraMode, HudSnapshot, PhotoLut, PhotoModeState, SurfaceType } from '@/lib/game/types';
import { useGameStore } from '@/lib/state/gameStore';
import { WORLD_HALF_SIZE, ROAD_GRID_LINES } from '@/lib/data/districts';
import { VirtualTouchInput } from '@/lib/game/input';

interface DrivingHudProps {
  hud: HudSnapshot;
  onPause: () => void;
  onCycleCamera: () => void;
  onReset: () => void;
  onToggleMute: () => void;
  onOpenGarage: () => void;
  onOpenMap: () => void;
  onOpenCareer: () => void;
  onEnterNearbyEvent: (eventId: string) => void;
  onTriggerPursuit: () => void;
  onTouchChange: (partial: Partial<VirtualTouchInput>) => void;
  onCycleHudDensity?: () => void;
  onToggleRadio?: () => void;
  onEnterPhotoMode?: () => void;
  onExitPhotoMode?: () => void;
  onPhotoParams?: (partial: Partial<PhotoModeState>) => void;
  onCapturePhoto?: () => void;
  onEnterReplay?: () => void;
  onExitReplay?: () => void;
  onReplayControl?: (opts: {
    playing?: boolean;
    speed?: 0.25 | 0.5 | 1 | 2;
    progress?: number;
    cameraPreset?: CameraMode;
  }) => void;
}

const SURFACE_LABELS: Record<SurfaceType, { label: string; color: string }> = {
  'dry-asphalt': { label: 'DRY', color: 'text-slate-300' },
  'wet-tarmac': { label: 'WET', color: 'text-sky-300' },
  puddle: { label: 'PUDDLE', color: 'text-cyan-300' },
  gravel: { label: 'GRAVEL', color: 'text-amber-300' },
  'steel-grating': { label: 'STEEL', color: 'text-slate-200' },
  'airport-concrete': { label: 'CONCRETE', color: 'text-emerald-300' },
  'rumble-strip': { label: 'RUMBLE', color: 'text-rose-300' },
};

const PHOTO_LUTS: { id: PhotoLut; label: string }[] = [
  { id: 'none', label: 'RAW' },
  { id: 'cinema', label: 'CINEMA' },
  { id: 'cyber', label: 'CYBER' },
  { id: 'golden', label: 'GOLDEN' },
  { id: 'mono', label: 'MONO' },
];

const REPLAY_SPEEDS: Array<0.25 | 0.5 | 1 | 2> = [0.25, 0.5, 1, 2];
const REPLAY_CAMS: Array<{ id: CameraMode; label: string }> = [
  { id: 'chase', label: 'Chase' },
  { id: 'close-chase', label: 'Close' },
  { id: 'hood', label: 'Hood' },
  { id: 'bumper', label: 'Bumper' },
];

function formatTime(sec: number): string {
  const m = Math.floor(sec / 60);
  const s = Math.floor(sec % 60);
  const ms = Math.floor((sec % 1) * 100);
  return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}.${String(ms).padStart(2, '0')}`;
}

export function DrivingHud({
  hud,
  onPause,
  onCycleCamera,
  onReset,
  onToggleMute,
  onOpenGarage,
  onOpenMap,
  onOpenCareer,
  onEnterNearbyEvent,
  onTriggerPursuit,
  onTouchChange,
  onCycleHudDensity,
  onToggleRadio,
  onEnterPhotoMode,
  onExitPhotoMode,
  onPhotoParams,
  onCapturePhoto,
  onEnterReplay,
  onExitReplay,
  onReplayControl,
}: DrivingHudProps) {
  const save = useGameStore((s) => s.save);
  const updateSettings = useGameStore((s) => s.updateSettings);
  const isDay = save.settings.weather === 'day';
  const radioEnabled = save.settings.radioEnabled ?? true;
  const density = hud.hudDensity ?? save.settings.hudDensity ?? 'standard';
  const photoMode = hud.photoMode?.active ? hud.photoMode : null;
  const replayState = hud.replayState?.active ? hud.replayState : null;
  const hideHudForPhoto = Boolean(photoMode?.hideHud);

  const isTouchDevice = React.useSyncExternalStore(
    () => () => {},
    () => 'ontouchstart' in window || navigator.maxTouchPoints > 0,
    () => false,
  );

  const showMobileControls =
    !photoMode &&
    !replayState &&
    (save.settings.mobileControlsMode === 'on' ||
      (save.settings.mobileControlsMode === 'auto' && isTouchDevice));

  const speedValue = save.settings.speedUnit === 'mph' ? Math.round(hud.speedKmh * 0.621371) : Math.round(hud.speedKmh);
  const speedUnitLabel = save.settings.speedUnit === 'mph' ? 'MPH' : 'KM/H';
  const rpmRatio = Math.max(0, Math.min(1, hud.rpm / Math.max(1, hud.redlineRpm)));
  const gearLabel = hud.gear === -1 ? 'R' : hud.gear === 0 ? 'N' : String(hud.gear);
  const surfaceInfo = SURFACE_LABELS[hud.surface ?? 'dry-asphalt'];
  const latG = hud.latG ?? 0;
  const longG = hud.longG ?? 0;
  const slipDeg = Math.abs(hud.slipAngleDeg ?? 0);
  const boostPsi = Math.round(hud.turboSpool * 22);
  const tireTempPct = Math.round(Math.max(0, Math.min(1, hud.tireTemp)) * 100);
  const tireTempColor = hud.tireTemp > 0.85 ? '#f43f5e' : hud.tireTemp >= 0.48 ? '#34d399' : '#38bdf8';

  const lutClass =
    photoMode && photoMode.lut !== 'none' ? `photo-lut-${photoMode.lut}` : '';

  // Minimap coordinate converter centered on player
  const mapSize = 152;
  const mapRange = 460;
  const toMapX = (wx: number) => mapSize / 2 + ((wx - hud.playerX) / mapRange) * (mapSize / 2);
  const toMapY = (wz: number) => mapSize / 2 + ((wz - hud.playerZ) / mapRange) * (mapSize / 2);
  const rotateMap = density === 'telemetry';

  const showSpeedLines = !photoMode && !replayState && hud.speedKmh > 220;

  return (
    <>
      {/* Optional Photo Mode LUT / DoF CSS Overlay */}
      {photoMode && (photoMode.lut !== 'none' || photoMode.dofBlur > 0.2) && (
        <div
          className={`fixed inset-0 z-[5] pointer-events-none ${lutClass}`}
          style={
            photoMode.dofBlur > 0.2
              ? {
                  boxShadow: `inset 0 0 ${Math.round(photoMode.dofBlur * 18)}px rgba(2, 6, 23, 0.72)`,
                  outline: `${Math.round(photoMode.dofBlur)}px solid rgba(15, 23, 42, 0.08)`,
                }
              : undefined
          }
        />
      )}

      {/* High-speed peripheral radial lines */}
      {showSpeedLines && (
        <div
          className="fixed inset-0 z-[6] pointer-events-none speed-lines-overlay"
          style={{ opacity: Math.min(0.85, (hud.speedKmh - 220) / 140) }}
        />
      )}

      <div
        className={`fixed inset-0 z-10 pointer-events-none flex flex-col justify-between p-4 sm:p-5 ${
          hud.repairFlash
            ? 'repair-vignette'
            : hud.nitrousActive
              ? 'boost-vignette'
              : hud.heatLevel >= 1 && hud.policeState !== 'cooldown'
                ? 'pursuit-vignette'
                : ''
        }`}
      >
        {/* TOP PERIMETER */}
        <div className="flex flex-wrap sm:flex-nowrap items-start justify-between gap-2 sm:gap-4">
          {/* Top-Left: Location & Race Info */}
          {!hideHudForPhoto && !photoMode ? (
            <div className="space-y-2 max-w-[210px] sm:max-w-xs min-w-0">
              <div className="panel-surface rounded px-3 sm:px-3.5 py-1.5 sm:py-2 inline-flex flex-col max-w-full">
                <span className="font-display text-xs sm:text-sm font-bold tracking-wide text-white truncate">
                  {hud.activeEventName ?? hud.districtName}
                </span>
                <span className="text-[10px] sm:text-[11px] text-slate-300 font-mono-num truncate">
                  ${save.cash.toLocaleString()} · {save.reputation} REP
                  {density !== 'minimal' && ` · ${hud.cameraMode.replace('-', ' ').toUpperCase()}`}
                </span>
              </div>

              {density !== 'minimal' && hud.activeEventName && hud.activeEventType !== 'drag' && (
                <div className="panel-surface rounded px-3.5 py-2 flex items-center gap-4 text-xs font-mono-num">
                  <div>
                    <div className="text-[10px] text-slate-400">POS</div>
                    <div className="font-display text-lg font-bold text-cyan-300 leading-none">
                      {hud.racePosition}/{hud.raceTotal}
                    </div>
                  </div>
                  {hud.totalLaps > 1 && (
                    <div>
                      <div className="text-[10px] text-slate-400">LAP</div>
                      <div className="font-display text-lg font-bold text-white leading-none">
                        {hud.lap}/{hud.totalLaps}
                      </div>
                    </div>
                  )}
                  <div>
                    <div className="text-[10px] text-slate-400">TIME</div>
                    <div className="font-display text-base font-semibold text-slate-100 leading-none">
                      {formatTime(hud.raceTimer)}
                    </div>
                  </div>
                  <div>
                    <div className="text-[10px] text-slate-400">NEXT</div>
                    <div className="font-mono-num text-sm text-amber-300 leading-none">{hud.distanceToNextM}m</div>
                  </div>
                </div>
              )}

              {density !== 'minimal' && hud.ghostDeltaMs !== null && hud.ghostDeltaMs !== undefined && (
                <div
                  className={`panel-surface rounded px-3 py-1 text-[11px] font-mono-num font-bold inline-block ${
                    hud.ghostDeltaMs <= 0 ? 'text-emerald-300' : 'text-rose-300'
                  }`}
                >
                  GHOST {hud.ghostDeltaMs <= 0 ? '' : '+'}
                  {(hud.ghostDeltaMs / 1000).toFixed(2)}s
                </div>
              )}

              {density !== 'minimal' && hud.activeEventType === 'highway-speed' && hud.speedTrapTarget > 0 && (
                <div className="panel-surface rounded px-3 py-1.5 text-xs font-mono-num text-amber-300">
                  Peak {hud.speedTrapPeak} / Target {hud.speedTrapTarget} km/h
                </div>
              )}

              {density !== 'minimal' && hud.extractionState?.active && (
                <div className="panel-surface rounded px-3.5 py-2 space-y-1 border-rose-500/40">
                  <div className="flex items-center justify-between gap-4 text-xs font-semibold">
                    <span className={hud.extractionState.recovered ? 'text-emerald-300' : 'text-rose-300'}>
                      {hud.extractionState.recovered ? 'DELIVER TO EXTRACTION' : 'LOCATE LOCKUP CARGO'}
                    </span>
                    <span className="font-mono-num text-white">{Math.ceil(hud.extractionState.timeRemaining)}s</span>
                  </div>
                  <div className="text-[11px] text-slate-300 font-mono-num">
                    Distance: {hud.extractionState.rivalDistanceM}m
                  </div>
                </div>
              )}

              {density !== 'minimal' && hud.outrunTargetName && (
                <div
                  className={`panel-surface rounded px-3 py-1.5 text-[11px] font-mono-num font-semibold ${
                    isDay ? 'text-amber-800 border-amber-500/50' : 'text-amber-300 border-amber-400/40'
                  }`}
                >
                  OUTRUN: {hud.outrunTargetName}
                </div>
              )}
            </div>
          ) : (
            <div />
          )}

          {/* Top-Center: Pursuit, Drift & Transient Status Badges */}
          {!hideHudForPhoto && !photoMode && !replayState && density !== 'minimal' && (
            <div className="hidden md:flex flex-col items-center gap-2">
              {hud.heatLevel > 0 && (
                <div className="panel-surface rounded px-4 py-2 border-rose-500/50 text-center space-y-1 min-w-[260px]">
                  <div className="flex items-center justify-center gap-2 text-xs font-display font-bold tracking-wider text-rose-400">
                    <ShieldAlert className="w-4 h-4" />
                    HEAT {hud.heatLevel} · {hud.policeState.toUpperCase()} · {hud.rewardMultiplier}x
                    {hud.chopperActive && (
                      <span className="ml-1 px-1.5 py-0.5 rounded bg-rose-500/25 text-rose-200 text-[9px] tracking-widest">
                        AIR
                      </span>
                    )}
                  </div>
                  <div className="text-[11px] text-slate-200">{hud.pursuitCallout}</div>
                  <div className="flex items-center gap-2 text-[10px] font-mono-num text-slate-300 justify-center">
                    <span>Units: {hud.policeUnitsNearby}</span>
                    <span>·</span>
                    <span>Escape: {hud.escapeProbability}%</span>
                    <span>·</span>
                    <span className="text-emerald-300">+${hud.pursuitBonusCash.toLocaleString()}</span>
                  </div>
                  {hud.cooldownProgress > 0 && (
                    <div className="w-full h-1.5 bg-slate-800 rounded overflow-hidden">
                      <div
                        className="h-full bg-cyan-400 transition-all"
                        style={{ width: `${Math.round(hud.cooldownProgress * 100)}%` }}
                      />
                    </div>
                  )}
                  {hud.bustedProgress > 0 && (
                    <div className="w-full h-1.5 bg-slate-800 rounded overflow-hidden">
                      <div
                        className="h-full bg-rose-500 transition-all"
                        style={{ width: `${Math.round(hud.bustedProgress * 100)}%` }}
                      />
                    </div>
                  )}
                </div>
              )}

              {(hud.isDrifting || hud.driftCurrent > 0 || hud.activeEventType === 'drift') && (
                <div className="panel-surface rounded px-4 py-1.5 text-center border-fuchsia-400/40">
                  <div className="font-display text-xl font-bold text-fuchsia-300 tabular-nums leading-tight">
                    {hud.driftCurrent > 0
                      ? `+${hud.driftCurrent.toLocaleString()} ×${hud.driftMultiplier}`
                      : hud.driftTotal.toLocaleString()}
                  </div>
                  <div className="text-[10px] text-slate-300 tracking-wider font-mono-num">
                    {hud.isDrifting ? `DRIFT ${Math.round(hud.driftAngleDeg)}°` : 'BANKED DRIFT SCORE'}
                  </div>
                </div>
              )}

              {hud.spikeStripWarning && (
                <div className="panel-surface rounded px-3.5 py-1.5 border-rose-500 text-rose-300 text-xs font-display font-bold tracking-wider flex items-center gap-1.5 animate-pulse">
                  <AlertTriangle className="w-4 h-4" />
                  SPIKE STRIP AHEAD
                </div>
              )}

              {(hud.drafting ?? 0) > 0.2 && (
                <div className="panel-surface rounded px-3 py-1 border-cyan-400/50 text-cyan-200 text-[11px] font-mono-num font-bold flex items-center gap-1.5">
                  <Wind className="w-3.5 h-3.5 text-cyan-300" />
                  SLIPSTREAM {Math.round((hud.drafting ?? 0) * 100)}%
                </div>
              )}

              {hud.tirePuncture && (
                <div className="panel-surface rounded px-3 py-1 border-rose-500/60 text-rose-300 text-[11px] font-mono-num font-bold">
                  TIRE PUNCTURED - FIND REPAIR
                </div>
              )}
            </div>
          )}

          {/* Top-Right: Compact Action Buttons (theme toggle rightmost) */}
          {!photoMode && !replayState && (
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
                aria-label={save.settings.muted ? 'Unmute Audio [M]' : 'Mute Audio [M]'}
                title="Mute (M)"
                onClick={(e) => {
                  e.currentTarget.blur();
                  onToggleMute();
                }}
                className="w-9 h-9 flex items-center justify-center panel-surface rounded text-slate-200 hover:text-cyan-300 cursor-pointer shrink-0"
              >
                {save.settings.muted ? <VolumeX className="w-4 h-4 text-rose-400" /> : <Volume2 className="w-4 h-4" />}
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
                  updateSettings({ weather: isDay ? 'clear-night' : 'day' });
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
          )}
        </div>

        {/* CENTER: Countdown, Drag Tree, Activity Callouts & Radio Banner */}
        <div className="flex flex-col items-center justify-center gap-3">
          {!photoMode && !replayState && hud.countdown > 0 && (
            <div className="font-display text-7xl font-bold text-cyan-300 hud-text-shadow tabular-nums">
              {Math.ceil(hud.countdown)}
            </div>
          )}

          {!photoMode && !replayState && hud.activityCallout && (
            <div className="panel-surface-strong rounded px-5 py-2 border-cyan-400/60 text-center">
              <div className="font-display text-base sm:text-lg font-bold tracking-wide text-cyan-200">
                {hud.activityCallout}
              </div>
            </div>
          )}

          {!photoMode && !replayState && hud.radioBanner && (
            <div className="panel-surface rounded px-4 py-1.5 border-fuchsia-400/40 max-w-md text-center">
              <span className="text-[10px] font-bold tracking-widest text-fuchsia-300 uppercase mr-2">SPOTTER</span>
              <span className="text-xs text-slate-100">{hud.radioBanner}</span>
            </div>
          )}

          {!photoMode && !replayState && hud.dragState && (
            <div className="panel-surface rounded-lg px-5 py-3 text-center space-y-2">
              <div className="text-[11px] font-semibold tracking-widest text-slate-300 uppercase">
                {hud.dragState.phase === 'staging'
                  ? 'Hold Revs · Staging'
                  : hud.dragState.phase === 'countdown'
                    ? 'Watch the Lights'
                    : hud.dragState.perfectLaunch
                      ? 'Perfect Launch!'
                      : 'Launch!'}
              </div>
              <div className="flex items-center justify-center gap-3">
                {[0, 1, 2].map((idx) => (
                  <div
                    key={idx}
                    className="w-5 h-5 rounded-full border border-slate-700"
                    style={{
                      backgroundColor:
                        hud.dragState && hud.dragState.treeStage >= idx ? '#f59e0b' : 'rgba(15,23,42,0.7)',
                    }}
                  />
                ))}
                <div
                  className="w-6 h-6 rounded-full border border-slate-700"
                  style={{
                    backgroundColor: hud.dragState.treeStage >= 3 ? '#10b981' : 'rgba(15,23,42,0.7)',
                  }}
                />
              </div>
              {hud.dragState.reactionTimeMs !== null && (
                <div className="text-xs font-mono-num text-cyan-300">
                  Reaction: {hud.dragState.reactionTimeMs}ms
                </div>
              )}
              <div className="w-48 h-1.5 bg-slate-800 rounded overflow-hidden mx-auto">
                <div
                  className="h-full bg-emerald-400"
                  style={{ width: `${Math.round(hud.dragState.playerProgress * 100)}%` }}
                />
              </div>
            </div>
          )}

          {!photoMode && !replayState && hud.nearbyEventId && !hud.activeEventName && (
            <button
              type="button"
              onClick={() => hud.nearbyEventId && onEnterNearbyEvent(hud.nearbyEventId)}
              className="pointer-events-auto panel-surface px-5 py-2.5 rounded border-cyan-400/70 text-sm font-semibold text-white hover:bg-cyan-500/20 transition-colors cursor-pointer"
            >
              Enter {hud.nearbyEventName} <span className="text-cyan-300 font-mono-num ml-1">[E]</span>
            </button>
          )}
        </div>

        {/* BOTTOM PERIMETER: Replay Dock / Photo Dock / Standard HUD */}
        {photoMode ? (
          <div className="pointer-events-auto mx-auto w-full max-w-2xl panel-surface-strong rounded-lg p-3.5 space-y-2.5">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2 text-xs font-display font-bold tracking-wider text-cyan-300">
                <Aperture className="w-4 h-4" />
                PHOTO MODE
                <span className="text-[10px] font-mono-num text-slate-400 font-normal">Drag to orbit · Scroll to zoom</span>
              </div>
              <div className="flex items-center gap-1.5">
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
                  onClick={() => onCapturePhoto?.()}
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
        ) : replayState ? (
          <div className="pointer-events-auto mx-auto w-full max-w-2xl panel-surface-strong rounded-lg p-3.5 space-y-2.5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2 text-xs font-display font-bold tracking-wider text-amber-300">
                <Film className="w-4 h-4" />
                REPLAY THEATER
                <span className="font-mono-num text-slate-300 font-normal">
                  {formatTime(replayState.currentSec)} / {formatTime(replayState.durationSec)}
                </span>
              </div>
              <button
                type="button"
                onClick={() => onExitReplay?.()}
                className="px-2.5 py-1 rounded text-[11px] bg-slate-800 text-slate-200 hover:text-rose-300 flex items-center gap-1 cursor-pointer"
              >
                <X className="w-3.5 h-3.5" />
                Exit Replay
              </button>
            </div>
            <input
              type="range"
              min={0}
              max={1}
              step={0.002}
              value={replayState.progress}
              onChange={(e) => onReplayControl?.({ progress: Number(e.target.value) })}
              className="w-full nl-range"
              aria-label="Replay timeline scrubber"
            />
            <div className="flex flex-wrap items-center justify-between gap-2 text-[11px]">
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => onReplayControl?.({ playing: !replayState.playing })}
                  className="px-3 py-1 rounded bg-cyan-400 text-slate-950 font-semibold flex items-center gap-1 cursor-pointer"
                >
                  {replayState.playing ? <Pause className="w-3.5 h-3.5" /> : <Play className="w-3.5 h-3.5" />}
                  {replayState.playing ? 'Pause' : 'Play'}
                </button>
                {REPLAY_SPEEDS.map((spd) => (
                  <button
                    key={spd}
                    type="button"
                    onClick={() => onReplayControl?.({ speed: spd })}
                    className={`px-2 py-1 rounded font-mono-num cursor-pointer ${
                      replayState.speed === spd
                        ? 'bg-amber-400 text-slate-950 font-bold'
                        : 'bg-slate-800 text-slate-300 hover:text-white'
                    }`}
                  >
                    {spd}x
                  </button>
                ))}
              </div>
              <div className="flex items-center gap-1">
                {REPLAY_CAMS.map((c) => (
                  <button
                    key={c.id}
                    type="button"
                    onClick={() => onReplayControl?.({ cameraPreset: c.id })}
                    className={`px-2 py-1 rounded text-[10px] cursor-pointer ${
                      replayState.cameraPreset === c.id
                        ? 'bg-cyan-400/25 text-cyan-200 border border-cyan-400/50'
                        : 'bg-slate-800 text-slate-300 hover:text-white'
                    }`}
                  >
                    {c.label}
                  </button>
                ))}
              </div>
            </div>
          </div>
        ) : (
          <div className="flex items-end justify-between gap-4">
            {/* Bottom-Left: Live Road & Blip Minimap */}
            {density !== 'minimal' && save.settings.showMinimap ? (
              <div
                className="panel-surface rounded overflow-hidden hidden sm:block relative"
                style={{ width: mapSize, height: mapSize }}
              >
                <svg width={mapSize} height={mapSize} viewBox={`0 0 ${mapSize} ${mapSize}`} aria-label="Minimap">
                  <rect width={mapSize} height={mapSize} fill="#070c17" />
                  <g
                    transform={
                      rotateMap
                        ? `translate(${mapSize / 2}, ${mapSize / 2}) rotate(${(hud.playerHeading * 180) / Math.PI}) translate(${-mapSize / 2}, ${-mapSize / 2})`
                        : undefined
                    }
                  >
                    <rect
                      x={toMapX(-WORLD_HALF_SIZE)}
                      y={toMapY(-WORLD_HALF_SIZE)}
                      width={((WORLD_HALF_SIZE * 2) / mapRange) * (mapSize / 2)}
                      height={((WORLD_HALF_SIZE * 2) / mapRange) * (mapSize / 2)}
                      fill="none"
                      stroke="rgba(148,163,184,0.22)"
                      strokeWidth="1"
                    />
                    {ROAD_GRID_LINES.map((line) => (
                      <React.Fragment key={line}>
                        <line
                          x1={toMapX(line)}
                          y1={toMapY(-WORLD_HALF_SIZE)}
                          x2={toMapX(line)}
                          y2={toMapY(WORLD_HALF_SIZE)}
                          stroke="rgba(148,163,184,0.34)"
                          strokeWidth="3"
                        />
                        <line
                          x1={toMapX(-WORLD_HALF_SIZE)}
                          y1={toMapY(line)}
                          x2={toMapX(WORLD_HALF_SIZE)}
                          y2={toMapY(line)}
                          stroke="rgba(148,163,184,0.34)"
                          strokeWidth="3"
                        />
                      </React.Fragment>
                    ))}
                    {hud.checkpointPath.length > 1 && (
                      <polyline
                        fill="none"
                        stroke="#22d3ee"
                        strokeWidth="2"
                        strokeOpacity="0.65"
                        points={hud.checkpointPath.map((p) => `${toMapX(p.x)},${toMapY(p.z)}`).join(' ')}
                      />
                    )}
                    {hud.blips.map((b, i) => {
                      const bx = toMapX(b.x);
                      const bz = toMapY(b.z);
                      if (b.type === 'chopper') {
                        return (
                          <g key={`chop-${i}`} transform={`translate(${bx}, ${bz})`}>
                            <circle r={6} fill="none" stroke="#f43f5e" strokeWidth="1.2" />
                            <line x1={-5} y1={0} x2={5} y2={0} stroke="#f43f5e" strokeWidth="1.2" />
                            <line x1={0} y1={-5} x2={0} y2={5} stroke="#f43f5e" strokeWidth="1.2" />
                          </g>
                        );
                      }
                      if (b.type === 'breaker' || b.type === 'repair') {
                        return (
                          <rect
                            key={`${b.type}-${i}`}
                            x={bx - 3.2}
                            y={bz - 3.2}
                            width={6.4}
                            height={6.4}
                            fill={b.color}
                            stroke="#020617"
                            strokeWidth="0.6"
                          />
                        );
                      }
                      if (b.type === 'spike') {
                        return (
                          <polygon
                            key={`sp-${i}`}
                            points={`${bx},${bz - 4} ${bx + 4},${bz + 3} ${bx - 4},${bz + 3}`}
                            fill="#f43f5e"
                          />
                        );
                      }
                      return (
                        <circle
                          key={`${b.type}-${i}`}
                          cx={bx}
                          cy={bz}
                          r={b.active ? 4.8 : b.type === 'police' ? 3.5 : b.type === 'trap' ? 3.2 : 2.8}
                          fill={b.color}
                        />
                      );
                    })}
                  </g>
                  {/* Player directional chevron */}
                  <g
                    transform={`translate(${mapSize / 2}, ${mapSize / 2}) rotate(${
                      rotateMap ? 0 : (-hud.playerHeading * 180) / Math.PI
                    })`}
                  >
                    <polygon points="0,-6 4.5,5 0,2.5 -4.5,5" fill="#f8fafc" />
                  </g>
                </svg>
              </div>
            ) : (
              <div />
            )}

            {/* Dev diagnostics */}
            {density !== 'minimal' && save.settings.showDevDiagnostics && (
              <div className="panel-surface rounded px-3 py-1.5 text-[11px] font-mono-num text-slate-300 hidden md:block">
                FPS {hud.fps} · X {Math.round(hud.playerX)} · Z {Math.round(hud.playerZ)} · DMG{' '}
                {Math.round(hud.damage * 100)}% · Tire {tireTempPct}%
              </div>
            )}

            {/* Bottom-Right: Telemetry Widget + Digital Tach & Speedometer */}
            <div className="flex items-end gap-2.5 ml-auto">
              {density === 'telemetry' && (
                <div className="panel-surface rounded-lg p-2.5 hidden sm:flex items-center gap-3 text-[10px] font-mono-num">
                  {/* Live SVG G-Force Dot Plot */}
                  <div className="flex flex-col items-center">
                    <svg width="56" height="56" viewBox="-28 -28 56 56" aria-label="G-Force plot">
                      <circle cx="0" cy="0" r="24" fill="#070c17" stroke="rgba(148,163,184,0.35)" strokeWidth="1" />
                      <circle cx="0" cy="0" r="12" fill="none" stroke="rgba(148,163,184,0.2)" strokeWidth="1" />
                      <line x1="-24" y1="0" x2="24" y2="0" stroke="rgba(148,163,184,0.2)" strokeWidth="1" />
                      <line x1="0" y1="-24" x2="0" y2="24" stroke="rgba(148,163,184,0.2)" strokeWidth="1" />
                      <circle
                        cx={Math.max(-20, Math.min(20, latG * 10))}
                        cy={Math.max(-20, Math.min(20, longG * 10))}
                        r="4"
                        fill="#22d3ee"
                      />
                    </svg>
                    <span className="text-slate-400 mt-0.5">
                      {Math.hypot(latG, longG).toFixed(1)}G
                    </span>
                  </div>

                  {/* Tire Temp Ring */}
                  <div className="flex flex-col items-center">
                    <svg width="46" height="46" viewBox="0 0 46 46" aria-label="Tire temperature">
                      <circle cx="23" cy="23" r="18" fill="none" stroke="#1e293b" strokeWidth="4" />
                      <circle
                        cx="23"
                        cy="23"
                        r="18"
                        fill="none"
                        stroke={tireTempColor}
                        strokeWidth="4"
                        strokeDasharray={`${Math.round((tireTempPct / 100) * 113)} 113`}
                        transform="rotate(-90 23 23)"
                      />
                      <text
                        x="23"
                        y="26"
                        textAnchor="middle"
                        fill={isDay ? '#0f172a' : '#f8fafc'}
                        fontSize="10"
                        fontWeight="700"
                      >
                        {tireTempPct}
                      </text>
                    </svg>
                    <span className="text-slate-400 mt-0.5">TIRE</span>
                  </div>

                  {/* Boost PSI & Slip Angle */}
                  <div className="space-y-1 text-left min-w-[58px]">
                    <div>
                      <div className="text-slate-400">BOOST</div>
                      <div className="text-cyan-300 font-bold">{boostPsi} PSI</div>
                    </div>
                    <div>
                      <div className="text-slate-400">SLIP</div>
                      <div className={slipDeg > 14 ? 'text-fuchsia-300 font-bold' : 'text-slate-100 font-bold'}>
                        {slipDeg.toFixed(0)}°
                      </div>
                    </div>
                  </div>
                </div>
              )}

              <div className="panel-surface rounded-lg px-4 py-3 min-w-[190px] sm:min-w-[224px] space-y-2">
                {/* Shift-Light LED Bar in telemetry mode */}
                {density === 'telemetry' && (
                  <div className="flex items-center gap-1" aria-label="Shift lights">
                    {Array.from({ length: 10 }).map((_, idx) => {
                      const threshold = (idx + 1) / 10;
                      const lit = rpmRatio >= threshold;
                      const bg = !lit
                        ? '#1e293b'
                        : idx >= 8
                          ? hud.shiftLight
                            ? '#ffffff'
                            : '#f43f5e'
                          : idx >= 6
                            ? '#f59e0b'
                            : '#22d3ee';
                      return <span key={idx} className="h-1.5 flex-1 rounded-sm" style={{ backgroundColor: bg }} />;
                    })}
                  </div>
                )}

                <div className="flex items-end justify-between gap-4">
                  <div className="leading-none">
                    <div
                      className="font-display text-4xl sm:text-5xl font-bold text-white tabular-nums tracking-tight"
                      data-testid="hud-speed"
                    >
                      {speedValue}
                    </div>
                    <div className="flex items-center gap-2 mt-1">
                      <span className="text-[10px] font-semibold tracking-widest text-slate-400">
                        {speedUnitLabel}
                      </span>
                      {density !== 'minimal' && (
                        <span className={`text-[9px] font-mono-num font-bold tracking-wider ${surfaceInfo.color}`}>
                          {surfaceInfo.label}
                        </span>
                      )}
                    </div>
                  </div>
                  <div className="text-right leading-none">
                    <div className="text-[10px] text-slate-400 tracking-wider">GEAR</div>
                    <div
                      className={`font-display text-3xl font-bold ${
                        hud.shiftLight ? 'text-rose-400' : 'text-cyan-300'
                      }`}
                      data-testid="hud-gear"
                    >
                      {gearLabel}
                    </div>
                  </div>
                </div>

                {/* RPM Strip */}
                <div className="w-full h-2 bg-slate-900 rounded-sm overflow-hidden">
                  <div
                    className="h-full transition-[width] duration-75"
                    style={{
                      width: `${Math.round(rpmRatio * 100)}%`,
                      backgroundColor: rpmRatio > 0.88 ? '#f43f5e' : rpmRatio > 0.72 ? '#f59e0b' : '#22d3ee',
                    }}
                  />
                </div>

                {/* Nitrous Bar (segmented in telemetry mode) */}
                <div className="flex items-center gap-2">
                  <span className="text-[10px] font-semibold text-cyan-300 tracking-wider">NOS</span>
                  {density === 'telemetry' ? (
                    <div className="flex-1 flex gap-0.5 h-2">
                      {Array.from({ length: 8 }).map((_, idx) => {
                        const filled = hud.nitrous >= (idx + 0.35) / 8;
                        return (
                          <span
                            key={idx}
                            className="flex-1 rounded-sm"
                            style={{
                              backgroundColor: filled
                                ? hud.nitrousActive
                                  ? '#e879f9'
                                  : '#22d3ee'
                                : '#0f172a',
                            }}
                          />
                        );
                      })}
                    </div>
                  ) : (
                    <div className="flex-1 h-1.5 bg-slate-900 rounded-sm overflow-hidden">
                      <div
                        className="h-full transition-[width] duration-75"
                        style={{
                          width: `${Math.round(hud.nitrous * 100)}%`,
                          backgroundColor: hud.nitrousActive ? '#e879f9' : '#22d3ee',
                        }}
                      />
                    </div>
                  )}
                </div>
              </div>
            </div>
          </div>
        )}

        {/* Mobile Touch Controls */}
        {showMobileControls && (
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
        )}
      </div>
    </>
  );
}
