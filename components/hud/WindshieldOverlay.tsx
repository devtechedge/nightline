'use client';

import React, { useEffect, useRef } from 'react';
import { CameraMode, WeatherMode } from '@/lib/game/types';
import { SeededRng } from '@/lib/game/rng';

interface WindshieldOverlayProps {
  cameraMode: CameraMode;
  weather: WeatherMode;
  speedKmh: number;
  nitrousActive: boolean;
  active: boolean;
}

interface DropStreak {
  x: number;
  y: number;
  len: number;
  speed: number;
  alpha: number;
  width: number;
}

export const WindshieldOverlay = React.memo(function WindshieldOverlay({
  cameraMode,
  weather,
  speedKmh,
  nitrousActive,
  active,
}: WindshieldOverlayProps) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const speedRef = useRef(speedKmh);
  const nosRef = useRef(nitrousActive);

  useEffect(() => {
    speedRef.current = speedKmh;
    nosRef.current = nitrousActive;
  }, [speedKmh, nitrousActive]);

  const showRain =
    active &&
    (cameraMode === 'cockpit' || cameraMode === 'hood') &&
    (weather === 'light-rain' || weather === 'heavy-rain');
  const showSpeedLines = active && (speedKmh > 240 || nitrousActive);

  useEffect(() => {
    if (!showRain && !showSpeedLines) return;
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const resize = () => {
      const dpr = Math.min(window.devicePixelRatio || 1, 1.5);
      canvas.width = Math.max(1, Math.floor(window.innerWidth * dpr));
      canvas.height = Math.max(1, Math.floor(window.innerHeight * dpr));
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    };
    resize();
    window.addEventListener('resize', resize);

    const rng = new SeededRng(42429);
    const dropCount = weather === 'heavy-rain' ? 76 : 34;
    const drops: DropStreak[] = Array.from({ length: dropCount }, () => ({
      x: rng.next(),
      y: rng.next(),
      len: 10 + rng.next() * 24,
      speed: 0.28 + rng.next() * 0.55,
      alpha: 0.16 + rng.next() * 0.32,
      width: 1 + rng.next() * 1.4,
    }));

    const rayAngles = Array.from({ length: 28 }, (_, i) => (i / 28) * Math.PI * 2 + rng.next() * 0.12);
    let raf = 0;
    let lastTs = 0;

    const frame = (ts: number) => {
      const dt = lastTs > 0 ? Math.min(0.05, (ts - lastTs) / 1000) : 0.016;
      lastTs = ts;
      const w = window.innerWidth;
      const h = window.innerHeight;
      ctx.clearRect(0, 0, w, h);

      const curSpeed = speedRef.current;
      const speedNorm = Math.max(0, Math.min(1, curSpeed / 300));

      if (showRain) {
        // Subtle rain condensation mist around windshield perimeter
        const mistGrad = ctx.createRadialGradient(w * 0.5, h * 0.52, Math.min(w, h) * 0.28, w * 0.5, h * 0.52, Math.max(w, h) * 0.65);
        mistGrad.addColorStop(0, 'rgba(186, 230, 253, 0)');
        mistGrad.addColorStop(1, weather === 'heavy-rain' ? 'rgba(148, 197, 232, 0.14)' : 'rgba(148, 197, 232, 0.08)');
        ctx.fillStyle = mistGrad;
        ctx.fillRect(0, 0, w, h);

        ctx.lineCap = 'round';
        for (let i = 0; i < drops.length; i += 1) {
          const d = drops[i];
          const px = d.x * w;
          const py = d.y * h;
          const dx = (px - w * 0.5) / Math.max(1, w * 0.5);
          const dy = (py - h * 0.56) / Math.max(1, h * 0.5);
          // At low speed raindrops trickle downward; at high speed they fan outward off the windshield.
          const vx = dx * speedNorm * 0.72;
          const vy = (1 - speedNorm * 0.85) * d.speed * 0.75 + dy * speedNorm * 0.55;

          const drawLen = d.len * (0.75 + speedNorm * 1.9);
          const mag = Math.hypot(vx, vy) || 1;
          const ex = px + (vx / mag) * drawLen;
          const ey = py + (vy / mag) * drawLen;

          ctx.strokeStyle = `rgba(186, 230, 253, ${d.alpha.toFixed(2)})`;
          ctx.lineWidth = d.width;
          ctx.beginPath();
          ctx.moveTo(px, py);
          ctx.lineTo(ex, ey);
          ctx.stroke();

          d.x += vx * dt * 0.85;
          d.y += vy * dt * 0.85;
          if (d.x < -0.05 || d.x > 1.05 || d.y < -0.05 || d.y > 1.05) {
            d.x = rng.next();
            d.y = speedNorm > 0.45 ? 0.25 + rng.next() * 0.5 : -0.04;
          }
        }

        // Animated twin windshield wiper blades during rain in cockpit/hood views
        const wiperFreq = weather === 'heavy-rain' ? 0.0052 : 0.0028;
        const sweep = (Math.sin(ts * wiperFreq) + 1) * 0.5;
        const baseY = h + 18;
        const bladeLen = Math.min(w * 0.36, h * 0.72);
        const angle = -Math.PI * 0.08 - sweep * (Math.PI * 0.52);
        ctx.strokeStyle = 'rgba(15, 23, 42, 0.72)';
        ctx.lineWidth = 6;
        ctx.lineCap = 'round';
        for (const pivotFrac of [0.28, 0.72]) {
          const px = w * pivotFrac;
          const tx = px + Math.cos(angle) * bladeLen;
          const ty = baseY + Math.sin(angle) * bladeLen;
          ctx.beginPath();
          ctx.moveTo(px, baseY);
          ctx.lineTo(tx, ty);
          ctx.stroke();
          // Faint rubber edge highlight
          ctx.strokeStyle = 'rgba(148, 163, 184, 0.35)';
          ctx.lineWidth = 1.5;
          ctx.beginPath();
          ctx.moveTo(px + Math.cos(angle) * bladeLen * 0.28, baseY + Math.sin(angle) * bladeLen * 0.28);
          ctx.lineTo(tx, ty);
          ctx.stroke();
          ctx.strokeStyle = 'rgba(15, 23, 42, 0.72)';
          ctx.lineWidth = 6;
        }
      }

      if (curSpeed > 240 || nosRef.current) {
        const cx = w * 0.5;
        const cy = h * 0.5;
        const maxR = Math.hypot(cx, cy);
        const intensity = nosRef.current
          ? 0.55
          : Math.min(0.42, (curSpeed - 240) / 160 * 0.42);
        const color = nosRef.current ? '232, 121, 249' : '186, 230, 253';
        const phase = (ts * 0.008) % 1;

        ctx.lineWidth = 1.4;
        for (let i = 0; i < rayAngles.length; i += 1) {
          const ang = rayAngles[i];
          const offset = (phase + (i * 0.37) % 1) % 1;
          const rStart = maxR * (0.58 + offset * 0.16);
          const rEnd = maxR * (0.86 + offset * 0.18);
          ctx.strokeStyle = `rgba(${color}, ${(intensity * (0.35 + (i % 3) * 0.2)).toFixed(2)})`;
          ctx.beginPath();
          ctx.moveTo(cx + Math.cos(ang) * rStart, cy + Math.sin(ang) * rStart);
          ctx.lineTo(cx + Math.cos(ang) * rEnd, cy + Math.sin(ang) * rEnd);
          ctx.stroke();
        }
      }

      raf = window.requestAnimationFrame(frame);
    };

    raf = window.requestAnimationFrame(frame);
    return () => {
      window.cancelAnimationFrame(raf);
      window.removeEventListener('resize', resize);
    };
  }, [showRain, showSpeedLines, weather]);

  if (!showRain && !showSpeedLines) return null;

  return (
    <canvas
      ref={canvasRef}
      aria-hidden="true"
      className="fixed inset-0 z-[6] pointer-events-none w-full h-full"
    />
  );
});
