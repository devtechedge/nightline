'use client';

import React from 'react';
import { HudDensity, SurfaceType } from '@/lib/game/types';
import { SURFACE_LABELS } from '@/components/hud/hudUtils';

interface SpeedometerClusterProps {
  speedKmh: number;
  speedUnit: 'kmh' | 'mph';
  rpm: number;
  redlineRpm: number;
  gear: number;
  nitrous: number;
  nitrousActive: boolean;
  turboSpool: number;
  tireTemp: number;
  latG: number;
  longG: number;
  slipAngleDeg: number;
  shiftLight: boolean;
  surface: SurfaceType;
  density: HudDensity;
  isDay: boolean;
  compactForCockpit?: boolean;
}

export const SpeedometerCluster = React.memo(function SpeedometerCluster({
  speedKmh,
  speedUnit,
  rpm,
  redlineRpm,
  gear,
  nitrous,
  nitrousActive,
  turboSpool,
  tireTemp,
  latG,
  longG,
  slipAngleDeg,
  shiftLight,
  surface,
  density,
  isDay,
  compactForCockpit = false,
}: SpeedometerClusterProps) {
  const speedValue = speedUnit === 'mph' ? Math.round(speedKmh * 0.621371) : Math.round(speedKmh);
  const speedUnitLabel = speedUnit === 'mph' ? 'MPH' : 'KM/H';
  const rpmRatio = Math.max(0, Math.min(1, rpm / Math.max(1, redlineRpm)));
  const gearLabel = gear === -1 ? 'R' : gear === 0 ? 'N' : String(gear);
  const surfaceInfo = SURFACE_LABELS[surface];
  const slipDeg = Math.abs(slipAngleDeg);
  const boostPsi = Math.round(turboSpool * 22);
  const tireTempPct = Math.round(Math.max(0, Math.min(1, tireTemp)) * 100);
  const tireTempColor = tireTemp > 0.85 ? '#f43f5e' : tireTemp >= 0.48 ? '#34d399' : '#38bdf8';

  // In cockpit view, the 3D digital cluster already shows speed/RPM/gear clearly on the dash.
  // Keep a compact surface + NOS readout so it doesn't obstruct the cabin view.
  if (compactForCockpit) {
    return (
      <div className="panel-surface rounded-lg px-3.5 py-2 min-w-[144px] space-y-1.5 ml-auto">
        <div className="flex items-center justify-between text-[10px] font-mono-num">
          <span className="font-bold tracking-wider text-cyan-300">NOS</span>
          <span className={`font-bold tracking-wider ${surfaceInfo.color}`}>{surfaceInfo.label}</span>
        </div>
        <div className="w-full h-1.5 bg-slate-900 rounded-sm overflow-hidden">
          <div
            className="h-full transition-[width] duration-75"
            style={{
              width: `${Math.round(nitrous * 100)}%`,
              backgroundColor: nitrousActive ? '#e879f9' : '#22d3ee',
            }}
          />
        </div>
        <div className="sr-only" data-testid="hud-speed">
          {speedValue}
        </div>
        <div className="sr-only" data-testid="hud-gear">
          {gearLabel}
        </div>
      </div>
    );
  }

  return (
    <div className="flex items-end gap-2.5 ml-auto">
      {density === 'telemetry' && (
        <div className="panel-surface rounded-lg p-2.5 hidden sm:flex items-center gap-3 text-[10px] font-mono-num">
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
            <span className="text-slate-400 mt-0.5">{Math.hypot(latG, longG).toFixed(1)}G</span>
          </div>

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
        {density === 'telemetry' && (
          <div className="flex items-center gap-1" aria-label="Shift lights">
            {Array.from({ length: 10 }).map((_, idx) => {
              const threshold = (idx + 1) / 10;
              const lit = rpmRatio >= threshold;
              const bg = !lit
                ? '#1e293b'
                : idx >= 8
                  ? shiftLight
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
              <span className="text-[10px] font-semibold tracking-widest text-slate-400">{speedUnitLabel}</span>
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
              className={`font-display text-3xl font-bold ${shiftLight ? 'text-rose-400' : 'text-cyan-300'}`}
              data-testid="hud-gear"
            >
              {gearLabel}
            </div>
          </div>
        </div>

        <div className="w-full h-2 bg-slate-900 rounded-sm overflow-hidden">
          <div
            className="h-full transition-[width] duration-75"
            style={{
              width: `${Math.round(rpmRatio * 100)}%`,
              backgroundColor: rpmRatio > 0.88 ? '#f43f5e' : rpmRatio > 0.72 ? '#f59e0b' : '#22d3ee',
            }}
          />
        </div>

        <div className="flex items-center gap-2">
          <span className="text-[10px] font-semibold text-cyan-300 tracking-wider">NOS</span>
          {density === 'telemetry' ? (
            <div className="flex-1 flex gap-0.5 h-2">
              {Array.from({ length: 8 }).map((_, idx) => {
                const filled = nitrous >= (idx + 0.35) / 8;
                return (
                  <span
                    key={idx}
                    className="flex-1 rounded-sm"
                    style={{
                      backgroundColor: filled ? (nitrousActive ? '#e879f9' : '#22d3ee') : '#0f172a',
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
                  width: `${Math.round(nitrous * 100)}%`,
                  backgroundColor: nitrousActive ? '#e879f9' : '#22d3ee',
                }}
              />
            </div>
          )}
        </div>
      </div>
    </div>
  );
});
