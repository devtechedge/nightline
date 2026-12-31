'use client';

import React, { useState } from 'react';
import { DynoPoint } from '@/lib/data/upgrades';

interface DynoCurvePanelProps {
  idleRpm: number;
  redlineRpm: number;
  stockPoints: DynoPoint[];
  currentPoints: DynoPoint[];
  stockPeakHp: number;
  currentPeakHp: number;
  currentPeakTorque: number;
}

export const DynoCurvePanel = React.memo(function DynoCurvePanel({
  idleRpm,
  redlineRpm,
  stockPoints,
  currentPoints,
  stockPeakHp,
  currentPeakHp,
  currentPeakTorque,
}: DynoCurvePanelProps) {
  const [hoverIdx, setHoverIdx] = useState<number | null>(null);

  const chartW = 264;
  const chartH = 124;
  const padL = 8;
  const padR = 8;
  const padT = 14;
  const padB = 18;
  const innerW = chartW - padL - padR;
  const innerH = chartH - padT - padB;

  const maxVal =
    Math.max(100, currentPeakHp, currentPeakTorque, stockPeakHp, ...stockPoints.map((p) => p.torque)) * 1.12;

  const toX = (rpmNorm: number) => padL + rpmNorm * innerW;
  const toY = (val: number) => chartH - padB - (val / maxVal) * innerH;

  const toPath = (pts: DynoPoint[], key: 'hp' | 'torque') =>
    pts
      .map((p, idx) => `${idx === 0 ? 'M' : 'L'}${toX(p.rpmNorm).toFixed(1)},${toY(p[key]).toFixed(1)}`)
      .join(' ');

  const handleMove = (e: React.PointerEvent<SVGSVGElement>) => {
    const rect = e.currentTarget.getBoundingClientRect();
    const relX = (e.clientX - rect.left) / Math.max(1, rect.width);
    const norm = Math.max(0, Math.min(1, (relX * chartW - padL) / innerW));
    const idx = Math.round(norm * (currentPoints.length - 1));
    setHoverIdx(idx);
  };

  const hpGain = currentPeakHp - stockPeakHp;
  const activePt = hoverIdx !== null ? currentPoints[hoverIdx] : null;
  const activeRpm = activePt ? Math.round(idleRpm + activePt.rpmNorm * (redlineRpm - idleRpm)) : 0;

  return (
    <div className="shrink-0 lg:w-[280px] rounded bg-slate-900/80 border border-slate-800 p-2.5 flex flex-col justify-between">
      <div className="flex items-center justify-between text-[10px] font-mono-num">
        <span className="font-bold tracking-wider text-slate-300">DYNO SHEET</span>
        <span className="text-cyan-300 font-bold">{activePt ? Math.round(activePt.hp) : currentPeakHp} HP</span>
        <span className="text-amber-300 font-bold">
          {activePt ? Math.round(activePt.torque) : currentPeakTorque} Nm
        </span>
      </div>
      <svg
        width={chartW}
        height={chartH}
        viewBox={`0 0 ${chartW} ${chartH}`}
        className="w-full h-auto mt-1 cursor-crosshair select-none"
        aria-label="Interactive Horsepower and Torque Dyno Curve"
        onPointerMove={handleMove}
        onPointerLeave={() => setHoverIdx(null)}
      >
        {[0.25, 0.5, 0.75].map((g) => {
          const y = chartH - padB - g * innerH;
          return (
            <line key={g} x1={padL} y1={y} x2={chartW - padR} y2={y} stroke="rgba(148,163,184,0.16)" strokeWidth="1" />
          );
        })}
        <path
          d={toPath(stockPoints, 'hp')}
          fill="none"
          stroke="rgba(148,163,184,0.55)"
          strokeWidth="1.4"
          strokeDasharray="3 3"
        />
        <path
          d={toPath(stockPoints, 'torque')}
          fill="none"
          stroke="rgba(251,191,36,0.35)"
          strokeWidth="1.2"
          strokeDasharray="3 3"
        />
        <path d={toPath(currentPoints, 'torque')} fill="none" stroke="#f59e0b" strokeWidth="2" />
        <path d={toPath(currentPoints, 'hp')} fill="none" stroke="#22d3ee" strokeWidth="2.2" />

        {activePt && (
          <g>
            <line
              x1={toX(activePt.rpmNorm)}
              y1={padT}
              x2={toX(activePt.rpmNorm)}
              y2={chartH - padB}
              stroke="rgba(226,232,240,0.45)"
              strokeWidth="1"
              strokeDasharray="2 2"
            />
            <circle cx={toX(activePt.rpmNorm)} cy={toY(activePt.hp)} r="3.5" fill="#22d3ee" />
            <circle cx={toX(activePt.rpmNorm)} cy={toY(activePt.torque)} r="3" fill="#f59e0b" />
          </g>
        )}

        <text x={padL} y={chartH - 4} fill="currentColor" className="text-slate-400" fontSize="9">
          {Math.round(idleRpm / 1000)}k
        </text>
        {activePt && (
          <text
            x={chartW / 2}
            y={chartH - 4}
            textAnchor="middle"
            fill="currentColor"
            className="text-slate-200"
            fontSize="9"
            fontWeight="700"
          >
            {activeRpm.toLocaleString()} RPM
          </text>
        )}
        <text x={chartW - padR} y={chartH - 4} textAnchor="end" fill="currentColor" className="text-slate-400" fontSize="9">
          {(redlineRpm / 1000).toFixed(1)}k RPM
        </text>
      </svg>
      <div className="flex items-center justify-between text-[9px] font-mono-num text-slate-400">
        <span>Dashed: Stock ({stockPeakHp} HP)</span>
        <span className={hpGain >= 0 ? 'text-emerald-300' : 'text-rose-300'}>
          {hpGain >= 0 ? '+' : ''}
          {hpGain} HP
        </span>
      </div>
    </div>
  );
});
