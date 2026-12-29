'use client';

import React, { useMemo, useState } from 'react';
import { ArrowLeft, ChevronDown, ChevronUp, Plus, Trash2, ArrowUp, ArrowDown } from 'lucide-react';
import { useGameStore } from '@/lib/state/gameStore';
import { VEHICLES, getVehicleSpec } from '@/lib/data/vehicles';
import {
  computeDynoCurve,
  computeVehicleStats,
  DEFAULT_UPGRADES,
  getUpgradeCost,
  UPGRADE_SLOTS,
} from '@/lib/data/upgrades';
import { PaintFinish, VehicleCustomization, VinylDecal } from '@/lib/game/types';

interface GarageScreenProps {
  onExit: () => void;
  onPreviewChange: (vehicleId: string, custom: VehicleCustomization) => void;
}

type GarageTab = 'vehicles' | 'visual' | 'vinyl' | 'performance';

const PAINT_SWATCHES = [
  '#0ea5e9', '#22d3ee', '#38bdf8', '#f8fafc', '#cbd5e1',
  '#0f172a', '#ef4444', '#f43f5e', '#f59e0b', '#10b981',
  '#e879f9', '#8b5cf6',
];

export function GarageScreen({ onExit, onPreviewChange }: GarageScreenProps) {
  const save = useGameStore((s) => s.save);
  const selectVehicle = useGameStore((s) => s.selectVehicle);
  const buyVehicle = useGameStore((s) => s.buyVehicle);
  const upgradeVehicle = useGameStore((s) => s.upgradeVehicle);
  const updateCustomization = useGameStore((s) => s.updateCustomization);
  const addDecal = useGameStore((s) => s.addDecal);
  const updateDecal = useGameStore((s) => s.updateDecal);
  const removeDecal = useGameStore((s) => s.removeDecal);
  const reorderDecal = useGameStore((s) => s.reorderDecal);

  const [tab, setTab] = useState<GarageTab>('vehicles');
  const [collapsed, setCollapsed] = useState(false);
  const [inspectId, setInspectId] = useState(save.selectedVehicleId);
  const [selectedDecalId, setSelectedDecalId] = useState<string | null>(null);

  const spec = getVehicleSpec(inspectId);
  const owned = save.ownedVehicles[inspectId];
  const stats = useMemo(
    () => computeVehicleStats(spec, owned ? owned.upgrades : DEFAULT_UPGRADES),
    [spec, owned],
  );
  const stockDyno = useMemo(() => computeDynoCurve(spec, DEFAULT_UPGRADES, 18), [spec]);
  const currentDyno = useMemo(
    () => computeDynoCurve(spec, owned ? owned.upgrades : DEFAULT_UPGRADES, 18),
    [spec, owned],
  );

  const handleInspect = (id: string) => {
    setInspectId(id);
    const vSpec = getVehicleSpec(id);
    const ov = save.ownedVehicles[id];
    onPreviewChange(
      id,
      ov?.customization ?? {
        bodyKit: 0,
        frontBumper: 0,
        rearBumper: 0,
        hood: 0,
        spoiler: 1,
        sideSkirts: 0,
        rims: 0,
        exhaust: 0,
        paintColor: vSpec.defaultColor,
        paintAccent: vSpec.defaultAccent,
        paintFinish: 'metallic',
        windowTint: 0.65,
        neonColor: vSpec.defaultNeon,
        neonEnabled: true,
        rideHeight: 0,
        licensePlate: 'VSP-01',
        decals: [],
      },
    );
  };

  const applyCustom = (partial: Partial<VehicleCustomization>) => {
    if (!owned) return;
    const next = { ...owned.customization, ...partial };
    updateCustomization(inspectId, partial);
    onPreviewChange(inspectId, next);
  };

  const decalSeqRef = React.useRef(1);
  const handleAddDecal = (type: VinylDecal['type']) => {
    if (!owned) return;
    decalSeqRef.current += 1;
    const decal: VinylDecal = {
      id: `dec-${decalSeqRef.current}`,
      type,
      color: type === 'stripe' ? '#f8fafc' : '#22d3ee',
      x: 0,
      y: 0,
      scale: type === 'stripe' ? 0.65 : 0.9,
      rotation: 0,
      text: type === 'text' ? 'VESPER' : undefined,
    };
    addDecal(inspectId, decal);
    setSelectedDecalId(decal.id);
    onPreviewChange(inspectId, {
      ...owned.customization,
      decals: [...owned.customization.decals, decal],
    });
  };

  return (
    <div className="fixed inset-0 z-20 pointer-events-none flex flex-col justify-between p-4 sm:p-6">
      {/* Top Minimal Spec Bar (leaves 3D turntable unobstructed) */}
      <div className="flex items-start justify-between gap-4">
        <div className="flex items-center gap-3 pointer-events-auto">
          <button
            type="button"
            onClick={onExit}
            className="flex items-center gap-2 px-4 py-2.5 panel-surface rounded text-xs font-semibold text-white hover:border-cyan-400/60 cursor-pointer"
          >
            <ArrowLeft className="w-4 h-4 text-cyan-400" />
            Drive City
          </button>
          <div className="panel-surface rounded px-4 py-2">
            <div className="font-display text-lg font-bold text-white leading-tight">{spec.name}</div>
            <div className="text-[11px] text-slate-300 font-mono-num">
              {spec.manufacturer} · Class {stats.perfClass} ({stats.rating}) · 0-100 {stats.zeroToHundred}s
            </div>
          </div>
        </div>

        <div className="panel-surface rounded px-4 py-2 text-right font-mono-num">
          <div className="text-sm font-bold text-emerald-300">${save.cash.toLocaleString()}</div>
          <div className="text-[11px] text-amber-300">{save.reputation} REP</div>
        </div>
      </div>

      {/* Collapsible Unified Bottom Control Dock */}
      <div className="flex flex-col items-center w-full pointer-events-none">
        <button
          type="button"
          onClick={() => setCollapsed((c) => !c)}
          className="pointer-events-auto panel-surface border-b-0 rounded-t px-4 py-1 text-[11px] font-semibold text-slate-200 flex items-center gap-1.5 hover:text-cyan-300 cursor-pointer"
        >
          {collapsed ? <ChevronUp className="w-3.5 h-3.5" /> : <ChevronDown className="w-3.5 h-3.5" />}
          {collapsed ? 'Show Garage Controls' : 'Hide Controls (Drag to Orbit)'}
        </button>

        {!collapsed && (
          <div className="pointer-events-auto panel-surface-strong rounded-lg w-full max-w-[980px] p-4 space-y-3">
            {/* Compact Tab Bar + Inline Stat Readouts */}
            <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-800 pb-2.5">
              <div className="flex items-center gap-1.5" role="tablist" aria-label="Garage sections">
                {(
                  [
                    ['vehicles', 'Vehicles'],
                    ['visual', 'Visual'],
                    ['vinyl', 'Vinyls'],
                    ['performance', 'Performance'],
                  ] as [GarageTab, string][]
                ).map(([id, label]) => (
                  <button
                    key={id}
                    type="button"
                    role="tab"
                    aria-selected={tab === id}
                    onClick={() => setTab(id)}
                    className={`px-3.5 py-1.5 text-xs font-semibold rounded transition-colors cursor-pointer whitespace-nowrap ${
                      tab === id
                        ? 'bg-cyan-400 text-slate-950'
                        : 'bg-slate-900/70 text-slate-300 hover:text-white'
                    }`}
                  >
                    {label}
                  </button>
                ))}
              </div>

              <div className="flex items-center gap-4 text-[11px] font-mono-num text-slate-300">
                <span>SPD <strong className="text-white">{stats.topSpeedKmh}</strong></span>
                <span>ACC <strong className="text-cyan-300">{stats.accelScore}</strong></span>
                <span>GRP <strong className="text-emerald-300">{stats.gripScore}</strong></span>
                <span>BRK <strong className="text-amber-300">{stats.brakingScore}</strong></span>
                <span>NOS <strong className="text-fuchsia-300">{stats.nitrousScore}</strong></span>
              </div>
            </div>

            {/* VEHICLES TAB */}
            {tab === 'vehicles' && (
              <div className="flex gap-2.5 overflow-x-auto nl-scroll pb-1">
                {VEHICLES.map((v) => {
                  const isOwned = Boolean(save.ownedVehicles[v.id]);
                  const isSelected = save.selectedVehicleId === v.id;
                  const isInspect = inspectId === v.id;
                  const locked = !isOwned && save.reputation < v.unlockRep;
                  return (
                    <div
                      key={v.id}
                      onClick={() => handleInspect(v.id)}
                      className={`shrink-0 w-44 rounded p-3 border transition-colors cursor-pointer flex flex-col justify-between gap-2 ${
                        isInspect
                          ? 'bg-slate-800/90 border-cyan-400'
                          : 'bg-slate-900/60 border-slate-800 hover:border-slate-600'
                      }`}
                    >
                      <div>
                        <div className="text-xs font-bold text-white truncate">{v.name}</div>
                        <div className="text-[10px] text-slate-400 capitalize">
                          {v.category.replace('-', ' ')} · {v.handling.maxSpeedKmh} km/h
                        </div>
                      </div>
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          if (isOwned) {
                            selectVehicle(v.id);
                            handleInspect(v.id);
                          } else {
                            const ok = buyVehicle(v.id);
                            if (ok) handleInspect(v.id);
                          }
                        }}
                        disabled={locked}
                        className={`w-full py-1.5 rounded text-[11px] font-semibold cursor-pointer transition-colors ${
                          isSelected
                            ? 'bg-emerald-500/20 text-emerald-300 border border-emerald-500/40'
                            : isOwned
                              ? 'bg-cyan-400 text-slate-950 hover:bg-cyan-300'
                              : locked
                                ? 'bg-slate-800 text-slate-500 cursor-not-allowed'
                                : 'bg-amber-400 text-slate-950 hover:bg-amber-300'
                        }`}
                      >
                        {isSelected
                          ? 'Equipped'
                          : isOwned
                            ? 'Equip'
                            : locked
                              ? `${v.unlockRep} Rep Required`
                              : `Buy $${v.price.toLocaleString()}`}
                      </button>
                    </div>
                  );
                })}
              </div>
            )}

            {/* VISUAL TAB */}
            {tab === 'visual' && owned && (
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 text-xs max-h-48 overflow-y-auto nl-scroll pr-1">
                <div className="space-y-1.5">
                  <div className="text-slate-400 font-semibold">Paint Color</div>
                  <div className="flex flex-wrap gap-1.5">
                    {PAINT_SWATCHES.map((hex) => (
                      <button
                        key={hex}
                        type="button"
                        aria-label={`Paint ${hex}`}
                        onClick={() => applyCustom({ paintColor: hex })}
                        className={`w-6 h-6 rounded-sm border cursor-pointer ${
                          owned.customization.paintColor === hex ? 'border-white scale-110' : 'border-slate-700'
                        }`}
                        style={{ backgroundColor: hex }}
                      />
                    ))}
                  </div>
                  <div className="flex gap-1 pt-1">
                    {(['gloss', 'metallic', 'pearlescent', 'matte'] as PaintFinish[]).map((f) => (
                      <button
                        key={f}
                        type="button"
                        onClick={() => applyCustom({ paintFinish: f })}
                        className={`px-2 py-1 rounded text-[10px] capitalize cursor-pointer ${
                          owned.customization.paintFinish === f ? 'bg-cyan-400 text-slate-950 font-semibold' : 'bg-slate-800 text-slate-300'
                        }`}
                      >
                        {f}
                      </button>
                    ))}
                  </div>
                </div>

                <div className="space-y-1.5">
                  <label className="flex justify-between text-slate-400">
                    <span>Spoiler</span>
                    <span className="text-white font-mono-num">Tier {owned.customization.spoiler}</span>
                  </label>
                  <input
                    type="range"
                    min={0}
                    max={3}
                    step={1}
                    value={owned.customization.spoiler}
                    onChange={(e) => applyCustom({ spoiler: Number(e.target.value) })}
                    className="w-full nl-range"
                  />
                  <label className="flex justify-between text-slate-400">
                    <span>Body Kit</span>
                    <span className="text-white font-mono-num">Tier {owned.customization.bodyKit}</span>
                  </label>
                  <input
                    type="range"
                    min={0}
                    max={2}
                    step={1}
                    value={owned.customization.bodyKit}
                    onChange={(e) => applyCustom({ bodyKit: Number(e.target.value) })}
                    className="w-full nl-range"
                  />
                  <label className="flex justify-between text-slate-400">
                    <span>Rims</span>
                    <span className="text-white font-mono-num">Style {owned.customization.rims + 1}</span>
                  </label>
                  <input
                    type="range"
                    min={0}
                    max={3}
                    step={1}
                    value={owned.customization.rims}
                    onChange={(e) => applyCustom({ rims: Number(e.target.value) })}
                    className="w-full nl-range"
                  />
                </div>

                <div className="space-y-1.5">
                  <label className="flex justify-between text-slate-400">
                    <span>Hood</span>
                    <span className="text-white font-mono-num">Tier {owned.customization.hood}</span>
                  </label>
                  <input
                    type="range"
                    min={0}
                    max={2}
                    step={1}
                    value={owned.customization.hood}
                    onChange={(e) => applyCustom({ hood: Number(e.target.value) })}
                    className="w-full nl-range"
                  />
                  <label className="flex justify-between text-slate-400">
                    <span>Exhaust Tips</span>
                    <span className="text-white font-mono-num">Tier {owned.customization.exhaust}</span>
                  </label>
                  <input
                    type="range"
                    min={0}
                    max={2}
                    step={1}
                    value={owned.customization.exhaust}
                    onChange={(e) => applyCustom({ exhaust: Number(e.target.value) })}
                    className="w-full nl-range"
                  />
                  <label className="flex justify-between text-slate-400">
                    <span>Ride Height</span>
                    <span className="text-white font-mono-num">{Math.round(owned.customization.rideHeight * 100)}mm</span>
                  </label>
                  <input
                    type="range"
                    min={-0.08}
                    max={0.06}
                    step={0.01}
                    value={owned.customization.rideHeight}
                    onChange={(e) => applyCustom({ rideHeight: Number(e.target.value) })}
                    className="w-full nl-range"
                  />
                </div>

                <div className="space-y-1.5">
                  <div className="flex items-center justify-between text-slate-400">
                    <span>Underglow</span>
                    <button
                      type="button"
                      onClick={() => applyCustom({ neonEnabled: !owned.customization.neonEnabled })}
                      className={`px-2 py-0.5 rounded text-[10px] font-semibold cursor-pointer ${
                        owned.customization.neonEnabled ? 'bg-cyan-400 text-slate-950' : 'bg-slate-800 text-slate-400'
                      }`}
                    >
                      {owned.customization.neonEnabled ? 'On' : 'Off'}
                    </button>
                  </div>
                  <div className="flex flex-wrap gap-1.5">
                    {['#22d3ee', '#e879f9', '#f59e0b', '#10b981', '#f43f5e', '#f8fafc'].map((hex) => (
                      <button
                        key={hex}
                        type="button"
                        aria-label={`Neon ${hex}`}
                        onClick={() => applyCustom({ neonColor: hex, neonEnabled: true })}
                        className={`w-6 h-6 rounded-sm border cursor-pointer ${
                          owned.customization.neonColor === hex ? 'border-white' : 'border-slate-700'
                        }`}
                        style={{ backgroundColor: hex }}
                      />
                    ))}
                  </div>
                  <label className="block text-slate-400 pt-1">
                    License Plate
                    <input
                      type="text"
                      maxLength={8}
                      value={owned.customization.licensePlate}
                      onChange={(e) => applyCustom({ licensePlate: e.target.value.toUpperCase() })}
                      className="mt-1 w-full bg-slate-900 border border-slate-700 rounded px-2 py-1 text-white font-mono-num uppercase text-xs"
                    />
                  </label>
                </div>
              </div>
            )}

            {/* VINYL EDITOR TAB */}
            {tab === 'vinyl' && owned && (
              <div className="space-y-2.5 text-xs">
                <div className="flex flex-wrap items-center gap-1.5">
                  <span className="text-slate-400 mr-1">Add Layer:</span>
                  {(['stripe', 'chevron', 'diamond', 'triangle', 'circle', 'text'] as VinylDecal['type'][]).map((t) => (
                    <button
                      key={t}
                      type="button"
                      onClick={() => handleAddDecal(t)}
                      className="flex items-center gap-1 px-2.5 py-1 bg-slate-800 hover:bg-slate-700 rounded text-slate-200 capitalize cursor-pointer"
                    >
                      <Plus className="w-3 h-3 text-cyan-400" />
                      {t}
                    </button>
                  ))}
                </div>
                <div className="max-h-36 overflow-y-auto nl-scroll space-y-1.5">
                  {owned.customization.decals.length === 0 && (
                    <div className="text-slate-500 py-2">No vinyl layers added yet. Click a shape or stripe above to apply a livery.</div>
                  )}
                  {owned.customization.decals.map((d) => (
                    <div
                      key={d.id}
                      onClick={() => setSelectedDecalId(d.id)}
                      className={`flex flex-wrap items-center gap-2 p-2 rounded border ${
                        selectedDecalId === d.id ? 'bg-slate-800/90 border-cyan-400/60' : 'bg-slate-900/60 border-slate-800'
                      }`}
                    >
                      <input
                        type="color"
                        aria-label="Decal color"
                        value={d.color}
                        onChange={(e) => {
                          updateDecal(inspectId, d.id, { color: e.target.value });
                          onPreviewChange(inspectId, {
                            ...owned.customization,
                            decals: owned.customization.decals.map((x) => (x.id === d.id ? { ...x, color: e.target.value } : x)),
                          });
                        }}
                        className="w-6 h-6 bg-transparent border-0 cursor-pointer"
                      />
                      <span className="capitalize font-semibold text-white w-16">{d.type}</span>
                      {d.type === 'text' && (
                        <input
                          type="text"
                          maxLength={10}
                          value={d.text ?? ''}
                          onChange={(e) => updateDecal(inspectId, d.id, { text: e.target.value })}
                          className="w-24 bg-slate-950 border border-slate-700 rounded px-1.5 py-0.5 text-white uppercase"
                        />
                      )}
                      <label className="text-slate-400 flex items-center gap-1">
                        X
                        <input
                          type="range"
                          min={-1}
                          max={1}
                          step={0.05}
                          value={d.x}
                          onChange={(e) => updateDecal(inspectId, d.id, { x: Number(e.target.value) })}
                          className="w-16 nl-range"
                        />
                      </label>
                      <label className="text-slate-400 flex items-center gap-1">
                        Scale
                        <input
                          type="range"
                          min={0.2}
                          max={2.0}
                          step={0.05}
                          value={d.scale}
                          onChange={(e) => updateDecal(inspectId, d.id, { scale: Number(e.target.value) })}
                          className="w-16 nl-range"
                        />
                      </label>
                      <label className="text-slate-400 flex items-center gap-1">
                        Rot
                        <input
                          type="range"
                          min={-180}
                          max={180}
                          step={5}
                          value={d.rotation}
                          onChange={(e) => updateDecal(inspectId, d.id, { rotation: Number(e.target.value) })}
                          className="w-16 nl-range"
                        />
                      </label>
                      <div className="flex items-center gap-1 ml-auto">
                        <button
                          type="button"
                          aria-label="Move layer up"
                          onClick={() => reorderDecal(inspectId, d.id, -1)}
                          className="p-1 text-slate-400 hover:text-white cursor-pointer"
                        >
                          <ArrowUp className="w-3.5 h-3.5" />
                        </button>
                        <button
                          type="button"
                          aria-label="Move layer down"
                          onClick={() => reorderDecal(inspectId, d.id, 1)}
                          className="p-1 text-slate-400 hover:text-white cursor-pointer"
                        >
                          <ArrowDown className="w-3.5 h-3.5" />
                        </button>
                        <button
                          type="button"
                          aria-label="Remove decal layer"
                          onClick={() => removeDecal(inspectId, d.id)}
                          className="p-1 text-rose-400 hover:text-rose-300 cursor-pointer"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            )}

            {/* PERFORMANCE UPGRADES TAB */}
            {tab === 'performance' && owned && (() => {
              const chartW = 260;
              const chartH = 122;
              const padL = 8;
              const padR = 8;
              const padT = 12;
              const padB = 18;
              const maxVal = Math.max(
                100,
                currentDyno.peakHp,
                currentDyno.peakTorque,
                stockDyno.peakHp,
                stockDyno.peakTorque,
              ) * 1.12;
              const toPath = (pts: typeof stockDyno.points, key: 'hp' | 'torque') =>
                pts
                  .map((p, idx) => {
                    const x = padL + p.rpmNorm * (chartW - padL - padR);
                    const y = chartH - padB - (p[key] / maxVal) * (chartH - padT - padB);
                    return `${idx === 0 ? 'M' : 'L'}${x.toFixed(1)},${y.toFixed(1)}`;
                  })
                  .join(' ');
              return (
                <div className="flex flex-col lg:flex-row gap-3">
                  <div className="shrink-0 lg:w-[276px] rounded bg-slate-900/80 border border-slate-800 p-2.5 flex flex-col justify-between">
                    <div className="flex items-center justify-between text-[10px] font-mono-num">
                      <span className="font-bold tracking-wider text-slate-300">DYNO SHEET</span>
                      <span className="text-cyan-300 font-bold">{currentDyno.peakHp} HP</span>
                      <span className="text-amber-300 font-bold">{currentDyno.peakTorque} Nm</span>
                    </div>
                    <svg width={chartW} height={chartH} viewBox={`0 0 ${chartW} ${chartH}`} className="w-full h-auto mt-1" aria-label="Horsepower and Torque Dyno Curve">
                      {[0.25, 0.5, 0.75].map((g) => {
                        const y = chartH - padB - g * (chartH - padT - padB);
                        return (
                          <line key={g} x1={padL} y1={y} x2={chartW - padR} y2={y} stroke="rgba(148,163,184,0.16)" strokeWidth="1" />
                        );
                      })}
                      <path d={toPath(stockDyno.points, 'hp')} fill="none" stroke="rgba(148,163,184,0.55)" strokeWidth="1.4" strokeDasharray="3 3" />
                      <path d={toPath(stockDyno.points, 'torque')} fill="none" stroke="rgba(251,191,36,0.35)" strokeWidth="1.2" strokeDasharray="3 3" />
                      <path d={toPath(currentDyno.points, 'torque')} fill="none" stroke="#f59e0b" strokeWidth="2" />
                      <path d={toPath(currentDyno.points, 'hp')} fill="none" stroke="#22d3ee" strokeWidth="2.2" />
                      <text x={padL} y={chartH - 4} fill="#94a3b8" fontSize="9">
                        {Math.round(spec.handling.idleRpm / 1000)}k
                      </text>
                      <text x={chartW - padR} y={chartH - 4} textAnchor="end" fill="#94a3b8" fontSize="9">
                        {(spec.handling.redlineRpm / 1000).toFixed(1)}k RPM
                      </text>
                    </svg>
                    <div className="flex items-center justify-between text-[9px] font-mono-num text-slate-400">
                      <span>Dashed: Stock ({stockDyno.peakHp} HP)</span>
                      <span className="text-emerald-300">
                        {currentDyno.peakHp - stockDyno.peakHp >= 0 ? '+' : ''}
                        {currentDyno.peakHp - stockDyno.peakHp} HP
                      </span>
                    </div>
                  </div>
                  <div className="flex-1 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2 max-h-48 overflow-y-auto nl-scroll pr-1">
                    {UPGRADE_SLOTS.map((u) => {
                      const lvl = owned.upgrades[u.slot];
                      const cost = getUpgradeCost(u.slot, lvl);
                      const maxed = lvl >= 3;
                      const canAfford = save.cash >= cost;
                      return (
                        <div
                          key={u.slot}
                          className="rounded p-2.5 bg-slate-900/70 border border-slate-800 flex items-center justify-between gap-2"
                        >
                          <div className="min-w-0">
                            <div className="text-xs font-semibold text-white truncate">{u.label}</div>
                            <div className="text-[10px] text-slate-400">
                              {u.tierNames[lvl]} · {u.statFocus}
                            </div>
                            <div className="flex gap-1 mt-1">
                              {[1, 2, 3].map((pip) => (
                                <span
                                  key={pip}
                                  className={`h-1 w-5 rounded-sm ${pip <= lvl ? 'bg-cyan-400' : 'bg-slate-700'}`}
                                />
                              ))}
                            </div>
                          </div>
                          <button
                            type="button"
                            disabled={maxed || !canAfford}
                            onClick={() => upgradeVehicle(inspectId, u.slot)}
                            className={`shrink-0 px-2.5 py-1.5 rounded text-[10px] font-semibold font-mono-num cursor-pointer ${
                              maxed
                                ? 'bg-emerald-500/20 text-emerald-300 cursor-default'
                                : canAfford
                                  ? 'bg-cyan-400 text-slate-950 hover:bg-cyan-300'
                                  : 'bg-slate-800 text-slate-500 cursor-not-allowed'
                            }`}
                          >
                            {maxed ? 'MAX' : `$${cost.toLocaleString()}`}
                          </button>
                        </div>
                      );
                    })}
                  </div>
                </div>
              );
            })()}

            {(tab === 'visual' || tab === 'vinyl' || tab === 'performance') && !owned && (
              <div className="text-xs text-amber-300 py-3">
                Purchase {spec.name} in the Vehicles tab to unlock customization and tuning upgrades.
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
