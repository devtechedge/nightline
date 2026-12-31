'use client';

import React from 'react';
import { Play, Wrench, Map as MapIcon, Trophy, Settings, User, Sun, Moon } from 'lucide-react';
import { useGameStore } from '@/lib/state/gameStore';
import { getVehicleSpec } from '@/lib/data/vehicles';
import { computeVehicleStats } from '@/lib/data/upgrades';
import { PWAInstallButton } from '@/components/PWAInstallButton';

interface TitleScreenProps {
  onStartDriving: () => void;
  onOpenGarage: () => void;
}

export function TitleScreen({ onStartDriving, onOpenGarage }: TitleScreenProps) {
  const save = useGameStore((s) => s.save);
  const setScreen = useGameStore((s) => s.setScreen);
  const updateSettings = useGameStore((s) => s.updateSettings);
  const isDay = save.settings.weather === 'day';
  const vehicle = getVehicleSpec(save.selectedVehicleId);
  const owned = save.ownedVehicles[save.selectedVehicleId];
  const stats = owned ? computeVehicleStats(vehicle, owned.upgrades) : null;

  return (
    <div className="fixed inset-0 z-20 pointer-events-none flex flex-col justify-between p-4 sm:p-6 md:p-10">
      {/* Upper scrim for crisp text contrast without blocking central car showcase */}
      <div
        className="pointer-events-none fixed inset-x-0 top-0 h-64"
        style={{
          background: isDay
            ? 'linear-gradient(180deg, rgba(8,18,36,0.72) 0%, rgba(10,22,42,0.34) 58%, rgba(12,24,44,0) 100%)'
            : 'linear-gradient(180deg, rgba(5,8,17,0.82) 0%, rgba(5,8,17,0.38) 58%, rgba(5,8,17,0) 100%)',
        }}
      />
      <div
        className="pointer-events-none fixed inset-x-0 bottom-0 h-36"
        style={{
          background: isDay
            ? 'linear-gradient(0deg, rgba(10,18,32,0.68) 0%, rgba(10,18,32,0.24) 56%, rgba(10,18,32,0) 100%)'
            : 'linear-gradient(0deg, rgba(5,8,17,0.88) 0%, rgba(5,8,17,0.35) 60%, rgba(5,8,17,0) 100%)',
        }}
      />

      {/* Top Left Bespoke SVG Title Lockup + Minimal Utility Triggers */}
      <div className="relative z-10 flex items-start justify-between gap-2 sm:gap-6">
        <div className="space-y-3 sm:space-y-4 max-w-xl pointer-events-auto min-w-0">
          <svg
            viewBox="0 0 460 104"
            className="w-[172px] sm:w-[340px] md:w-[460px] max-w-full h-auto drop-shadow-[0_2px_8px_rgba(4,10,22,0.55)]"
            role="img"
            aria-label="NIGHTLINE: VESPER CITY"
          >
            <g>
              <polygon points="0,12 24,12 10,88 0,88" fill="#22d3ee" />
              <polygon points="28,12 36,12 22,88 14,88" fill="#e879f9" />
              <text
                x="48"
                y="62"
                fill="#f8fafc"
                fontFamily="var(--font-oxanium), sans-serif"
                fontWeight="700"
                fontSize="58"
                letterSpacing="5"
              >
                NIGHTLINE
              </text>
              <line x1="48" y1="74" x2="430" y2="74" stroke="#22d3ee" strokeWidth="2" strokeOpacity="0.8" />
              <text
                x="50"
                y="95"
                fill="#f1f5f9"
                fontFamily="var(--font-jakarta), sans-serif"
                fontWeight="600"
                fontSize="16"
                letterSpacing="10"
              >
                VESPER CITY
              </text>
            </g>
          </svg>

          <div className="flex flex-wrap items-center gap-2 sm:gap-3 pt-1">
            <button
              type="button"
              data-start="true"
              onClick={onStartDriving}
              className="flex items-center gap-2 px-5 sm:px-7 py-2.5 sm:py-3 bg-cyan-400 text-slate-950 font-display font-bold text-sm sm:text-base tracking-wider uppercase rounded hover:bg-cyan-300 active:scale-[0.98] transition-all cursor-pointer whitespace-nowrap shrink-0"
            >
              <Play className="w-4 h-4 fill-current" />
              Drive
            </button>
            <button
              type="button"
              onClick={onOpenGarage}
              className="flex items-center gap-1.5 sm:gap-2 px-4 sm:px-5 py-2.5 sm:py-3 panel-surface text-slate-100 font-semibold text-xs sm:text-sm tracking-wide uppercase rounded hover:border-cyan-400/60 transition-colors cursor-pointer whitespace-nowrap shrink-0"
            >
              <Wrench className="w-4 h-4 text-cyan-400" />
              Garage
            </button>
            <button
              type="button"
              onClick={() => setScreen('career')}
              className="flex items-center gap-1.5 sm:gap-2 px-4 sm:px-5 py-2.5 sm:py-3 panel-surface text-slate-100 font-semibold text-xs sm:text-sm tracking-wide uppercase rounded hover:border-amber-400/60 transition-colors cursor-pointer whitespace-nowrap shrink-0"
            >
              <Trophy className="w-4 h-4 text-amber-400" />
              Career
            </button>
          </div>
        </div>

        {/* Quiet Top-Right Utility Controls (Theme toggle rightmost) */}
        <div className="relative z-10 flex items-center gap-1 sm:gap-2 pointer-events-auto shrink-0 flex-none">
          <PWAInstallButton compact />
          <button
            type="button"
            aria-label="Open World Map"
            onClick={() => setScreen('map')}
            className="w-9 h-9 flex items-center justify-center panel-surface rounded text-slate-200 hover:text-cyan-300 hover:border-cyan-400/50 transition-colors cursor-pointer shrink-0"
          >
            <MapIcon className="w-4 h-4" />
          </button>
          <button
            type="button"
            aria-label="Open Profile"
            onClick={() => setScreen('profile')}
            className="w-9 h-9 flex items-center justify-center panel-surface rounded text-slate-200 hover:text-cyan-300 hover:border-cyan-400/50 transition-colors cursor-pointer shrink-0"
          >
            <User className="w-4 h-4" />
          </button>
          <button
            type="button"
            aria-label="Open Settings"
            onClick={() => setScreen('settings')}
            className="w-9 h-9 flex items-center justify-center panel-surface rounded text-slate-200 hover:text-cyan-300 hover:border-cyan-400/50 transition-colors cursor-pointer shrink-0"
          >
            <Settings className="w-4 h-4" />
          </button>
          <button
            type="button"
            data-theme-toggle="true"
            aria-label={isDay ? 'Switch to dark mode' : 'Switch to light mode'}
            title={isDay ? 'Switch to dark mode (Night)' : 'Switch to light mode (Sunny Day)'}
            onClick={() => updateSettings({ weather: isDay ? 'clear-night' : 'day' })}
            className="relative w-9 h-9 flex items-center justify-center panel-surface rounded hover:border-cyan-400/50 transition-colors cursor-pointer shrink-0 overflow-hidden"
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

      {/* Bottom Safe-Margin Bar: Active Build & Clean Control Hint */}
      <div className="relative z-10 flex flex-col sm:flex-row sm:items-end justify-between gap-2 sm:gap-3">
        <div className="pl-0 sm:pl-10 text-xs sm:text-sm text-slate-100 hud-text-shadow flex flex-wrap items-center gap-x-2.5 gap-y-1">
          <span className="font-semibold text-white">{vehicle.name}</span>
          <span aria-hidden="true" className="text-slate-300">·</span>
          <span className="font-mono-num text-cyan-300">Class {stats?.perfClass ?? 'D'} ({stats?.rating ?? 120})</span>
          <span aria-hidden="true" className="text-slate-300">·</span>
          <span className="font-mono-num text-emerald-300">${save.cash.toLocaleString()}</span>
          <span aria-hidden="true" className="text-slate-300">·</span>
          <span className="font-mono-num text-amber-300">Week {save.career.week}</span>
        </div>

        <p className="hidden sm:block text-xs text-slate-200 hud-text-shadow tracking-wide">
          WASD / Arrows Drive · Space Handbrake · Shift Nitrous · C Camera · E Enter Event · P Pause
        </p>
      </div>
    </div>
  );
}
