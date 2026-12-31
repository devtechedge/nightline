'use client';

import React, { useEffect, useRef } from 'react';
import { VinylDecal } from '@/lib/game/types';

interface LiveryEditorCanvasProps {
  paintColor: string;
  decals: VinylDecal[];
  selectedDecalId: string | null;
  mirrorSymmetry?: boolean;
  onSelectDecal: (id: string) => void;
  onMoveDecal: (id: string, x: number, y: number) => void;
}

const CANVAS_W = 320;
const CANVAS_H = 128;

export function LiveryEditorCanvas({
  paintColor,
  decals,
  selectedDecalId,
  mirrorSymmetry = false,
  onSelectDecal,
  onMoveDecal,
}: LiveryEditorCanvasProps) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const draggingIdRef = useRef<string | null>(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    ctx.clearRect(0, 0, CANVAS_W, CANVAS_H);

    // Subtle dark studio grid behind the hood/roof livery strip
    ctx.fillStyle = '#070c17';
    ctx.fillRect(0, 0, CANVAS_W, CANVAS_H);
    ctx.strokeStyle = 'rgba(148,163,184,0.12)';
    ctx.lineWidth = 1;
    for (let x = 32; x < CANVAS_W; x += 32) {
      ctx.beginPath();
      ctx.moveTo(x, 0);
      ctx.lineTo(x, CANVAS_H);
      ctx.stroke();
    }
    for (let y = 32; y < CANVAS_H; y += 32) {
      ctx.beginPath();
      ctx.moveTo(0, y);
      ctx.lineTo(CANVAS_W, y);
      ctx.stroke();
    }

    // Stylized top-down car silhouette body
    ctx.save();
    ctx.beginPath();
    ctx.roundRect(22, 16, CANVAS_W - 44, CANVAS_H - 32, 22);
    ctx.fillStyle = paintColor;
    ctx.fill();
    ctx.clip();

    // Windshield / glass cues
    ctx.fillStyle = 'rgba(15,23,42,0.48)';
    ctx.fillRect(108, 26, 26, CANVAS_H - 52);
    ctx.fillRect(204, 28, 22, CANVAS_H - 56);

    // Render decal layers in order
    for (const d of decals) {
      const cx = CANVAS_W / 2 + d.x * (CANVAS_W * 0.42);
      const cy = CANVAS_H / 2 + d.y * (CANVAS_H * 0.36);
      ctx.save();
      ctx.translate(cx, cy);
      ctx.rotate((d.rotation * Math.PI) / 180);
      ctx.fillStyle = d.color;
      ctx.strokeStyle = d.id === selectedDecalId ? '#ffffff' : 'transparent';
      ctx.lineWidth = 2;

      const s = 26 * d.scale;
      if (d.type === 'stripe') {
        ctx.fillRect(-CANVAS_W * 0.55, -s * 0.35, CANVAS_W * 1.1, s * 0.7);
      } else if (d.type === 'chevron') {
        ctx.beginPath();
        ctx.moveTo(-s * 0.5, -s * 0.7);
        ctx.lineTo(s * 0.5, 0);
        ctx.lineTo(-s * 0.5, s * 0.7);
        ctx.lineTo(-s * 0.1, 0);
        ctx.closePath();
        ctx.fill();
      } else if (d.type === 'diamond') {
        ctx.beginPath();
        ctx.moveTo(0, -s * 0.7);
        ctx.lineTo(s * 0.7, 0);
        ctx.lineTo(0, s * 0.7);
        ctx.lineTo(-s * 0.7, 0);
        ctx.closePath();
        ctx.fill();
      } else if (d.type === 'triangle') {
        ctx.beginPath();
        ctx.moveTo(s * 0.7, 0);
        ctx.lineTo(-s * 0.6, -s * 0.65);
        ctx.lineTo(-s * 0.6, s * 0.65);
        ctx.closePath();
        ctx.fill();
      } else if (d.type === 'circle') {
        ctx.beginPath();
        ctx.arc(0, 0, s * 0.55, 0, Math.PI * 2);
        ctx.fill();
      } else if (d.type === 'text') {
        ctx.font = `700 ${Math.max(10, Math.round(s * 0.75))}px sans-serif`;
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText((d.text || 'VESPER').toUpperCase(), 0, 0);
      }

      if (d.id === selectedDecalId) {
        ctx.setLineDash([4, 3]);
        ctx.strokeStyle = '#ffffff';
        ctx.strokeRect(-Math.min(72, s * 0.85), -Math.min(34, s * 0.65), Math.min(144, s * 1.7), Math.min(68, s * 1.3));
      }
      ctx.restore();
    }
    ctx.restore();

    // Car outline
    ctx.strokeStyle = 'rgba(226,232,240,0.45)';
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.roundRect(22, 16, CANVAS_W - 44, CANVAS_H - 32, 22);
    ctx.stroke();

    // Centerline guides
    ctx.strokeStyle = mirrorSymmetry ? 'rgba(251,191,36,0.65)' : 'rgba(34,211,238,0.22)';
    ctx.lineWidth = mirrorSymmetry ? 1.5 : 1;
    ctx.setLineDash([4, 4]);
    ctx.beginPath();
    ctx.moveTo(22, CANVAS_H / 2);
    ctx.lineTo(CANVAS_W - 22, CANVAS_H / 2);
    ctx.stroke();
    ctx.setLineDash([]);

    if (mirrorSymmetry && selectedDecalId) {
      const sel = decals.find((d) => d.id === selectedDecalId);
      if (sel && sel.type !== 'stripe' && Math.abs(sel.y) > 0.05) {
        const mx = CANVAS_W / 2 + sel.x * (CANVAS_W * 0.42);
        const my = CANVAS_H / 2 - sel.y * (CANVAS_H * 0.36);
        ctx.save();
        ctx.strokeStyle = 'rgba(251,191,36,0.65)';
        ctx.setLineDash([3, 3]);
        ctx.beginPath();
        ctx.arc(mx, my, Math.max(6, 12 * sel.scale), 0, Math.PI * 2);
        ctx.stroke();
        ctx.restore();
      }
    }
  }, [paintColor, decals, selectedDecalId, mirrorSymmetry]);

  const toNormalized = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const rect = e.currentTarget.getBoundingClientRect();
    const px = ((e.clientX - rect.left) / Math.max(1, rect.width)) * CANVAS_W;
    const py = ((e.clientY - rect.top) / Math.max(1, rect.height)) * CANVAS_H;
    const nx = Math.max(-1, Math.min(1, (px - CANVAS_W / 2) / (CANVAS_W * 0.42)));
    const ny = Math.max(-1, Math.min(1, (py - CANVAS_H / 2) / (CANVAS_H * 0.36)));
    return { px, py, nx: Math.round(nx * 20) / 20, ny: Math.round(ny * 20) / 20 };
  };

  const handlePointerDown = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (decals.length === 0) return;
    const { px, py } = toNormalized(e);
    let bestId = selectedDecalId;
    let bestDist = Infinity;
    for (let i = decals.length - 1; i >= 0; i -= 1) {
      const d = decals[i];
      const cx = CANVAS_W / 2 + d.x * (CANVAS_W * 0.42);
      const cy = CANVAS_H / 2 + d.y * (CANVAS_H * 0.36);
      const dist = Math.hypot(px - cx, py - cy);
      if (dist < bestDist) {
        bestDist = dist;
        bestId = d.id;
      }
    }
    const chosen = bestId ?? decals[decals.length - 1].id;
    draggingIdRef.current = chosen;
    onSelectDecal(chosen);
    e.currentTarget.setPointerCapture(e.pointerId);
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const id = draggingIdRef.current;
    if (!id) return;
    const { nx, ny } = toNormalized(e);
    onMoveDecal(id, nx, ny);
  };

  const handlePointerUp = () => {
    draggingIdRef.current = null;
  };

  return (
    <div className="shrink-0 space-y-1">
      <canvas
        ref={canvasRef}
        width={CANVAS_W}
        height={CANVAS_H}
        aria-label="Live draggable vinyl livery canvas"
        onPointerDown={handlePointerDown}
        onPointerMove={handlePointerMove}
        onPointerUp={handlePointerUp}
        onPointerCancel={handlePointerUp}
        className="w-full max-w-[320px] h-auto rounded border border-slate-700 cursor-grab active:cursor-grabbing touch-none"
      />
      <div className="max-w-[320px] text-[10px] leading-snug font-mono-num text-slate-400">
        Drag any vinyl layer on canvas to reposition live on car
      </div>
    </div>
  );
}
