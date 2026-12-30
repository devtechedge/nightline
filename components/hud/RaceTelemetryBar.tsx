'use client';

import React from 'react';
import { HudDensity, HudSnapshot } from '@/lib/game/types';
import { formatHudTime } from '@/components/hud/hudUtils';

interface RaceTelemetryBarProps {
  hud: HudSnapshot;
  cash: number;
  reputation: number;
  density: HudDensity;
  isDay: boolean;
}

export const RaceTelemetryBar = React.memo(function RaceTelemetryBar({
  hud,
  cash,
  reputation,
  density,
  isDay,
}: RaceTelemetryBarProps) {
  const duel = hud.outrunDuel;
  const duelTarget = duel?.targetDistanceM || 300;
  const duelRatio = duel ? Math.max(-1, Math.min(1, duel.distanceDeltaM / duelTarget)) : 0;

  return (
    <div className="space-y-2 max-w-[240px] sm:max-w-xs min-w-0">
      <div className="panel-surface rounded px-3 sm:px-3.5 py-1.5 sm:py-2 inline-flex flex-col max-w-full">
        <span className="font-display text-xs sm:text-sm font-bold tracking-wide text-white truncate">
          {hud.activeEventName ?? hud.districtName}
        </span>
        <span className="text-[10px] sm:text-[11px] text-slate-300 font-mono-num truncate">
          ${cash.toLocaleString()} · {reputation} REP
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
              {formatHudTime(hud.raceTimer)}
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

      {/* Rolling 1v1 Outrun Duel Tug-of-War Bar */}
      {density !== 'minimal' && duel?.active && (
        <div
          className="panel-surface rounded px-3.5 py-2 space-y-1.5 border-amber-400/50 min-w-[220px]"
          data-testid="outrun-duel-hud"
        >
          <div className="flex items-center justify-between gap-3 text-[11px] font-mono-num font-bold">
            <span className={isDay ? 'text-amber-800' : 'text-amber-300'}>
              OUTRUN · {duel.rivalName}
            </span>
            <span className={duel.distanceDeltaM >= 0 ? 'text-emerald-300' : 'text-rose-300'}>
              {duel.distanceDeltaM >= 0
                ? `+${Math.round(duel.distanceDeltaM)}m`
                : `${Math.round(duel.distanceDeltaM)}m`}
            </span>
          </div>
          <div className="relative h-2 bg-slate-900 rounded overflow-hidden">
            <div className="absolute inset-y-0 left-1/2 w-px bg-slate-500/80 z-10" />
            {duelRatio >= 0 ? (
              <div
                className="absolute inset-y-0 left-1/2 bg-emerald-400 transition-[width] duration-75"
                style={{ width: `${Math.round(duelRatio * 50)}%` }}
              />
            ) : (
              <div
                className="absolute inset-y-0 bg-rose-500 transition-[left,width] duration-75"
                style={{
                  left: `${50 + Math.round(duelRatio * 50)}%`,
                  width: `${Math.round(-duelRatio * 50)}%`,
                }}
              />
            )}
          </div>
          <div className="flex items-center justify-between text-[9px] font-mono-num text-slate-400">
            <span>-{duelTarget}m LOSE</span>
            <span className="text-emerald-300">
              ${duel.rewardCash.toLocaleString()} · +{duel.rewardRep} REP
            </span>
            <span>+{duelTarget}m WIN</span>
          </div>
        </div>
      )}

      {density !== 'minimal' && !duel?.active && hud.outrunTargetName && (
        <div
          className={`panel-surface rounded px-3 py-1.5 text-[11px] font-mono-num font-semibold ${
            isDay ? 'text-amber-800 border-amber-500/50' : 'text-amber-300 border-amber-400/40'
          }`}
        >
          OUTRUN: {hud.outrunTargetName}
        </div>
      )}
    </div>
  );
});
