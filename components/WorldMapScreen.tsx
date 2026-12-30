'use client';

import React, { useState } from 'react';
import { X, Navigation, Flag } from 'lucide-react';
import {
  DESTRUCTIBLE_BILLBOARDS,
  DISTRICTS,
  DRIFT_ZONES,
  ROAD_GRID_LINES,
  SPEED_TRAPS,
  STUNT_RAMPS,
  WORLD_HALF_SIZE,
} from '@/lib/data/districts';
import { RACE_EVENTS } from '@/lib/data/events';
import { useGameStore } from '@/lib/state/gameStore';
import { RaceType } from '@/lib/game/types';

interface WorldMapScreenProps {
  onClose: () => void;
  onStartEvent: (eventId: string) => void;
  onTeleport: (x: number, z: number) => void;
  playerX: number;
  playerZ: number;
}

const EVENT_COLORS: Record<RaceType, string> = {
  circuit: '#22d3ee',
  sprint: '#38bdf8',
  'time-trial': '#f8fafc',
  drift: '#e879f9',
  drag: '#34d399',
  'highway-speed': '#f59e0b',
  interception: '#f43f5e',
  stunt: '#fb7185',
  rival: '#f59e0b',
  extraction: '#f43f5e',
};

export function WorldMapScreen({
  onClose,
  onStartEvent,
  onTeleport,
  playerX,
  playerZ,
}: WorldMapScreenProps) {
  const save = useGameStore((s) => s.save);
  const [filter, setFilter] = useState<'all' | RaceType>('all');
  const [selectedId, setSelectedId] = useState<string>(RACE_EVENTS[0].id);

  const size = 560;
  const pad = 28;
  const scale = (size - pad * 2) / (WORLD_HALF_SIZE * 2);
  const mx = (x: number) => pad + (x + WORLD_HALF_SIZE) * scale;
  const mz = (z: number) => pad + (z + WORLD_HALF_SIZE) * scale;

  const filtered = filter === 'all' ? RACE_EVENTS : RACE_EVENTS.filter((e) => e.type === filter);
  const selected = RACE_EVENTS.find((e) => e.id === selectedId) ?? RACE_EVENTS[0];

  return (
    <div className="fixed inset-0 z-30 bg-[#050811]/92 flex items-center justify-center p-4 sm:p-6">
      <div className="panel-surface-strong rounded-lg w-full max-w-5xl max-h-[90vh] flex flex-col overflow-hidden">
        {/* Header */}
        <div className="flex flex-wrap items-center justify-between gap-3 px-5 py-3.5 border-b border-slate-800">
          <div>
            <h2 className="font-display text-xl font-bold text-white tracking-wide">Vesper City Map</h2>
            <p className="text-xs text-slate-400">Six interconnected districts · Fast travel or launch any street event</p>
          </div>
          <div className="flex flex-wrap items-center gap-2 text-[10px] font-mono-num" data-testid="world-progress-badges">
            <span className="px-2 py-1 rounded bg-slate-900 border border-slate-800 text-cyan-300">
              DISTRICTS {save.worldProgress?.discoveredDistrictIds.length ?? 0}/{DISTRICTS.length}
            </span>
            <span className="px-2 py-1 rounded bg-slate-900 border border-slate-800 text-amber-300">
              TRAPS {save.worldProgress?.clearedTrapIds.length ?? 0}/{SPEED_TRAPS.length}
            </span>
            <span className="px-2 py-1 rounded bg-slate-900 border border-slate-800 text-fuchsia-300">
              DRIFT {save.worldProgress?.clearedDriftZoneIds.length ?? 0}/{DRIFT_ZONES.length}
            </span>
            <span className="px-2 py-1 rounded bg-slate-900 border border-slate-800 text-emerald-300">
              RAMPS {save.worldProgress?.jumpedRampIds.length ?? 0}/{STUNT_RAMPS.length}
            </span>
            <span className="px-2 py-1 rounded bg-slate-900 border border-slate-800 text-rose-300">
              BOARDS {save.worldProgress?.smashedBillboardIds.length ?? 0}/{DESTRUCTIBLE_BILLBOARDS.length}
            </span>
            <button
              type="button"
              aria-label="Close World Map"
              onClick={onClose}
              className="p-2 rounded bg-slate-900 text-slate-300 hover:text-white cursor-pointer ml-1"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        <div className="flex flex-col lg:flex-row flex-1 min-h-0 overflow-hidden">
          {/* Interactive Map Canvas */}
          <div className="flex-1 flex items-center justify-center p-4 bg-[#060a14] min-h-[280px]">
            <svg viewBox={`0 0 ${size} ${size}`} className="w-full max-w-[500px] h-auto border border-slate-800 rounded bg-[#070d1b]">
              {/* District zone rings */}
              {DISTRICTS.map((d) => (
                <g key={d.id}>
                  <circle
                    cx={mx(d.center.x)}
                    cy={mz(d.center.z)}
                    r={d.radius * scale * 0.72}
                    fill={d.accentColor}
                    fillOpacity="0.06"
                    stroke={d.accentColor}
                    strokeOpacity="0.28"
                    strokeDasharray="4 4"
                  />
                  <text
                    x={mx(d.center.x)}
                    y={mz(d.center.z) - 6}
                    textAnchor="middle"
                    fill="#cbd5e1"
                    fontSize="11"
                    fontWeight="600"
                    opacity="0.72"
                  >
                    {d.name.toUpperCase()}
                  </text>
                </g>
              ))}

              {/* Road Network */}
              {ROAD_GRID_LINES.map((line) => (
                <React.Fragment key={line}>
                  <line
                    x1={mx(line)}
                    y1={mz(-WORLD_HALF_SIZE)}
                    x2={mx(line)}
                    y2={mz(WORLD_HALF_SIZE)}
                    stroke="#334155"
                    strokeWidth="6"
                  />
                  <line
                    x1={mx(-WORLD_HALF_SIZE)}
                    y1={mz(line)}
                    x2={mx(WORLD_HALF_SIZE)}
                    y2={mz(line)}
                    stroke="#334155"
                    strokeWidth="6"
                  />
                </React.Fragment>
              ))}

              {/* Event route preview for selected */}
              {selected.checkpoints.length > 1 && (
                <polyline
                  fill="none"
                  stroke={EVENT_COLORS[selected.type]}
                  strokeWidth="2.5"
                  strokeOpacity="0.8"
                  points={[selected.startPos, ...selected.checkpoints].map((p) => `${mx(p.x)},${mz(p.z)}`).join(' ')}
                />
              )}

              {/* Event pins */}
              {filtered.map((ev) => {
                const isSel = ev.id === selected.id;
                const done = save.career.completedEventIds.includes(ev.id);
                return (
                  <g
                    key={ev.id}
                    onClick={() => setSelectedId(ev.id)}
                    className="cursor-pointer"
                  >
                    <circle
                      cx={mx(ev.startPos.x)}
                      cy={mz(ev.startPos.z)}
                      r={isSel ? 10 : 7}
                      fill={EVENT_COLORS[ev.type]}
                      stroke={isSel ? '#ffffff' : '#050811'}
                      strokeWidth={isSel ? 2.5 : 1.5}
                      opacity={done ? 0.65 : 1}
                    />
                  </g>
                );
              })}

              {/* Player marker */}
              <circle cx={mx(playerX)} cy={mz(playerZ)} r={5.5} fill="#ffffff" stroke="#22d3ee" strokeWidth="2.5" />
            </svg>
          </div>

          {/* Sidebar Event List + Selected Detail */}
          <div className="w-full lg:w-80 border-t lg:border-t-0 lg:border-l border-slate-800 flex flex-col max-h-[45vh] lg:max-h-none">
            <div className="p-3 border-b border-slate-800 flex flex-wrap gap-1">
              {(['all', 'circuit', 'sprint', 'drift', 'drag', 'extraction', 'rival'] as const).map((f) => (
                <button
                  key={f}
                  type="button"
                  onClick={() => setFilter(f)}
                  className={`px-2 py-1 text-[10px] font-semibold uppercase rounded cursor-pointer ${
                    filter === f ? 'bg-cyan-400 text-slate-950' : 'bg-slate-900 text-slate-300 hover:text-white'
                  }`}
                >
                  {f}
                </button>
              ))}
            </div>

            <div className="flex-1 overflow-y-auto nl-scroll divide-y divide-slate-800/70">
              {filtered.map((ev) => {
                const done = save.career.completedEventIds.includes(ev.id);
                return (
                  <button
                    key={ev.id}
                    type="button"
                    onClick={() => setSelectedId(ev.id)}
                    className={`w-full text-left px-4 py-2.5 transition-colors cursor-pointer ${
                      ev.id === selected.id ? 'bg-slate-800/80' : 'hover:bg-slate-900/70'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-xs font-semibold text-white truncate">{ev.name}</span>
                      <span className="text-[10px] font-mono-num text-emerald-300">
                        ${ev.rewardCash.toLocaleString()}
                      </span>
                    </div>
                    <div className="text-[10px] text-slate-400 capitalize mt-0.5">
                      {ev.type.replace('-', ' ')} · Class {ev.recommendedClass} · {done ? 'Completed' : `Week ${ev.week}`}
                    </div>
                  </button>
                );
              })}
            </div>

            <div className="p-4 border-t border-slate-800 bg-slate-950/60 space-y-3">
              <div>
                <div className="font-display text-base font-bold text-white">{selected.name}</div>
                <p className="text-xs text-slate-400 mt-0.5">{selected.description}</p>
              </div>
              <div className="flex gap-2">
                <button
                  type="button"
                  onClick={() => onStartEvent(selected.id)}
                  className="flex-1 flex items-center justify-center gap-1.5 py-2 bg-cyan-400 text-slate-950 rounded text-xs font-bold hover:bg-cyan-300 cursor-pointer"
                >
                  <Flag className="w-3.5 h-3.5" />
                  Launch Event
                </button>
                <button
                  type="button"
                  onClick={() => onTeleport(selected.startPos.x, selected.startPos.z)}
                  className="flex items-center justify-center gap-1.5 px-3 py-2 bg-slate-800 text-slate-200 rounded text-xs font-semibold hover:bg-slate-700 cursor-pointer"
                >
                  <Navigation className="w-3.5 h-3.5" />
                  Travel
                </button>
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
