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
} from 'lucide-react';
import { HudSnapshot } from '@/lib/game/types';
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
}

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
}: DrivingHudProps) {
  const save = useGameStore((s) => s.save);
  const updateSettings = useGameStore((s) => s.updateSettings);
  const isDay = save.settings.weather === 'day';
  const isTouchDevice = React.useSyncExternalStore(
    () => () => {},
    () => 'ontouchstart' in window || navigator.maxTouchPoints > 0,
    () => false,
  );

  const showMobileControls =
    save.settings.mobileControlsMode === 'on' ||
    (save.settings.mobileControlsMode === 'auto' && isTouchDevice);

  const speedValue = save.settings.speedUnit === 'mph' ? Math.round(hud.speedKmh * 0.621371) : Math.round(hud.speedKmh);
  const speedUnitLabel = save.settings.speedUnit === 'mph' ? 'MPH' : 'KM/H';
  const rpmRatio = Math.max(0, Math.min(1, hud.rpm / Math.max(1, hud.redlineRpm)));
  const gearLabel = hud.gear === -1 ? 'R' : hud.gear === 0 ? 'N' : String(hud.gear);

  // Minimap coordinate converter centered on player
  const mapSize = 152;
  const mapRange = 460;
  const toMapX = (wx: number) => mapSize / 2 + ((wx - hud.playerX) / mapRange) * (mapSize / 2);
  const toMapY = (wz: number) => mapSize / 2 + ((wz - hud.playerZ) / mapRange) * (mapSize / 2);

  return (
    <div
      className={`fixed inset-0 z-10 pointer-events-none flex flex-col justify-between p-4 sm:p-5 ${
        hud.nitrousActive ? 'boost-vignette' : hud.heatLevel >= 1 && hud.policeState !== 'cooldown' ? 'pursuit-vignette' : ''
      }`}
    >
      {/* TOP PERIMETER: District / Event Status (Left) + Utility Icon Strip (Right) */}
      <div className="flex flex-wrap sm:flex-nowrap items-start justify-between gap-2 sm:gap-4">
        {/* Top-Left: Location & Race Info */}
        <div className="space-y-2 max-w-[200px] sm:max-w-xs min-w-0">
          <div className="panel-surface rounded px-3 sm:px-3.5 py-1.5 sm:py-2 inline-flex flex-col max-w-full">
            <span className="font-display text-xs sm:text-sm font-bold tracking-wide text-white truncate">
              {hud.activeEventName ?? hud.districtName}
            </span>
            <span className="text-[10px] sm:text-[11px] text-slate-300 font-mono-num truncate">
              ${save.cash.toLocaleString()} · {save.reputation} REP · {hud.cameraMode.replace('-', ' ').toUpperCase()}
            </span>
          </div>

          {hud.activeEventName && hud.activeEventType !== 'drag' && (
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

          {hud.activeEventType === 'highway-speed' && hud.speedTrapTarget > 0 && (
            <div className="panel-surface rounded px-3 py-1.5 text-xs font-mono-num text-amber-300">
              Peak {hud.speedTrapPeak} / Target {hud.speedTrapTarget} km/h
            </div>
          )}

          {hud.extractionState?.active && (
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
        </div>

        {/* Top-Center: Heat / Pursuit Alert & Drift Score */}
        <div className="hidden md:flex flex-col items-center gap-2">
          {hud.heatLevel > 0 && (
            <div className="panel-surface rounded px-4 py-2 border-rose-500/50 text-center space-y-1 min-w-[260px]">
              <div className="flex items-center justify-center gap-2 text-xs font-display font-bold tracking-wider text-rose-400">
                <ShieldAlert className="w-4 h-4" />
                HEAT {hud.heatLevel} · {hud.policeState.toUpperCase()} · {hud.rewardMultiplier}x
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
                {hud.isDrifting ? `DRIFT ${Math.round(hud.driftAngleDeg)}°` : `BANKED DRIFT SCORE`}
              </div>
            </div>
          )}
        </div>

        {/* Top-Right: Compact Action Buttons (theme toggle rightmost) */}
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
      </div>

      {/* CENTER: Countdown & Drag Christmas Tree */}
      <div className="flex flex-col items-center justify-center gap-3">
        {hud.countdown > 0 && (
          <div className="font-display text-7xl font-bold text-cyan-300 hud-text-shadow tabular-nums">
            {Math.ceil(hud.countdown)}
          </div>
        )}

        {hud.dragState && (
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

        {hud.nearbyEventId && !hud.activeEventName && (
          <button
            type="button"
            onClick={() => hud.nearbyEventId && onEnterNearbyEvent(hud.nearbyEventId)}
            className="pointer-events-auto panel-surface px-5 py-2.5 rounded border-cyan-400/70 text-sm font-semibold text-white hover:bg-cyan-500/20 transition-colors cursor-pointer"
          >
            Enter {hud.nearbyEventName} <span className="text-cyan-300 font-mono-num ml-1">[E]</span>
          </button>
        )}
      </div>

      {/* BOTTOM PERIMETER: Minimap (Left) + Digital Tach & Speedometer (Right) */}
      <div className="flex items-end justify-between gap-4">
        {/* Bottom-Left: Live Road & Blip Minimap */}
        {save.settings.showMinimap ? (
          <div className="panel-surface rounded overflow-hidden hidden sm:block" style={{ width: mapSize, height: mapSize }}>
            <svg width={mapSize} height={mapSize} viewBox={`0 0 ${mapSize} ${mapSize}`} aria-label="Minimap">
              <rect width={mapSize} height={mapSize} fill="#070c17" />
              {/* City perimeter */}
              <rect
                x={toMapX(-WORLD_HALF_SIZE)}
                y={toMapY(-WORLD_HALF_SIZE)}
                width={(WORLD_HALF_SIZE * 2 / mapRange) * (mapSize / 2)}
                height={(WORLD_HALF_SIZE * 2 / mapRange) * (mapSize / 2)}
                fill="none"
                stroke="rgba(148,163,184,0.22)"
                strokeWidth="1"
              />
              {/* Road Grid */}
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
              {/* Active route path */}
              {hud.checkpointPath.length > 1 && (
                <polyline
                  fill="none"
                  stroke="#22d3ee"
                  strokeWidth="2"
                  strokeOpacity="0.65"
                  points={hud.checkpointPath.map((p) => `${toMapX(p.x)},${toMapY(p.z)}`).join(' ')}
                />
              )}
              {/* Blips */}
              {hud.blips.map((b, i) => (
                <circle
                  key={`${b.type}-${i}`}
                  cx={toMapX(b.x)}
                  cy={toMapY(b.z)}
                  r={b.active ? 4.8 : b.type === 'police' ? 3.5 : 3}
                  fill={b.color}
                />
              ))}
              {/* Player directional chevron */}
              <g
                transform={`translate(${mapSize / 2}, ${mapSize / 2}) rotate(${(-hud.playerHeading * 180) / Math.PI})`}
              >
                <polygon points="0,-6 4.5,5 0,2.5 -4.5,5" fill="#f8fafc" />
              </g>
            </svg>
          </div>
        ) : (
          <div />
        )}

        {/* Dev diagnostics (only when enabled in Settings) */}
        {save.settings.showDevDiagnostics && (
          <div className="panel-surface rounded px-3 py-1.5 text-[11px] font-mono-num text-slate-300 hidden md:block">
            FPS {hud.fps} · X {Math.round(hud.playerX)} · Z {Math.round(hud.playerZ)} · DMG{' '}
            {Math.round(hud.damage * 100)}% · Tire {Math.round(hud.tireTemp * 100)}%
          </div>
        )}

        {/* Bottom-Right: Speedometer, Gear, RPM Bar & Nitrous */}
        <div className="panel-surface rounded-lg px-4 py-3 min-w-[190px] sm:min-w-[220px] space-y-2 ml-auto">
          <div className="flex items-end justify-between gap-4">
            <div className="leading-none">
              <div className="font-display text-4xl sm:text-5xl font-bold text-white tabular-nums tracking-tight" data-testid="hud-speed">
                {speedValue}
              </div>
              <div className="text-[10px] font-semibold tracking-widest text-slate-400 mt-1">
                {speedUnitLabel}
              </div>
            </div>
            <div className="text-right leading-none">
              <div className="text-[10px] text-slate-400 tracking-wider">GEAR</div>
              <div className="font-display text-3xl font-bold text-cyan-300" data-testid="hud-gear">
                {gearLabel}
              </div>
            </div>
          </div>

          {/* RPM Segmented Strip */}
          <div className="w-full h-2 bg-slate-900 rounded-sm overflow-hidden">
            <div
              className="h-full transition-[width] duration-75"
              style={{
                width: `${Math.round(rpmRatio * 100)}%`,
                backgroundColor: rpmRatio > 0.88 ? '#f43f5e' : rpmRatio > 0.72 ? '#f59e0b' : '#22d3ee',
              }}
            />
          </div>

          {/* Nitrous Bar */}
          <div className="flex items-center gap-2">
            <span className="text-[10px] font-semibold text-cyan-300 tracking-wider">NOS</span>
            <div className="flex-1 h-1.5 bg-slate-900 rounded-sm overflow-hidden">
              <div
                className="h-full transition-[width] duration-75"
                style={{
                  width: `${Math.round(hud.nitrous * 100)}%`,
                  backgroundColor: hud.nitrousActive ? '#e879f9' : '#22d3ee',
                }}
              />
            </div>
          </div>
        </div>
      </div>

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
  );
}
