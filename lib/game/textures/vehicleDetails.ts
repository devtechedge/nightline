import * as THREE from 'three';
import type { VinylDecal } from '@/lib/game/types';
import { createSeededRand } from './cache';

export function createCarbonFiberTexture(): {
  map: THREE.CanvasTexture;
  bumpMap: THREE.CanvasTexture;
} {
  const size = 64;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;
  ctx.fillStyle = '#090c12';
  ctx.fillRect(0, 0, size, size);

  const step = 8;
  for (let y = 0; y < size; y += step) {
    for (let x = 0; x < size; x += step) {
      const diag = ((x + y) / step) % 2 === 0;
      const g = ctx.createLinearGradient(x, y, x + step, y + step);
      if (diag) {
        g.addColorStop(0, '#1e2533');
        g.addColorStop(0.5, '#0b0f17');
        g.addColorStop(1, '#18202c');
      } else {
        g.addColorStop(0, '#0a0d14');
        g.addColorStop(0.5, '#222b3a');
        g.addColorStop(1, '#090d14');
      }
      ctx.fillStyle = g;
      ctx.fillRect(x, y, step, step);
    }
  }

  const map = new THREE.CanvasTexture(canvas);
  map.wrapS = THREE.RepeatWrapping;
  map.wrapT = THREE.RepeatWrapping;
  map.repeat.set(6, 6);
  map.colorSpace = THREE.SRGBColorSpace;

  const bumpMap = new THREE.CanvasTexture(canvas);
  bumpMap.wrapS = THREE.RepeatWrapping;
  bumpMap.wrapT = THREE.RepeatWrapping;
  bumpMap.repeat.set(6, 6);

  return { map, bumpMap };
}

export function createGrilleMeshTexture(): THREE.CanvasTexture {
  const size = 128;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;
  ctx.fillStyle = '#04060a';
  ctx.fillRect(0, 0, size, size);

  ctx.strokeStyle = '#1e293b';
  ctx.lineWidth = 3;
  const r = 10;
  for (let y = 0; y < size + r; y += r * 1.5) {
    const offset = Math.round(y / (r * 1.5)) % 2 === 0 ? 0 : r * 0.86;
    for (let x = -r; x < size + r; x += r * 1.72) {
      ctx.beginPath();
      for (let i = 0; i < 6; i++) {
        const a = (Math.PI / 3) * i + Math.PI / 6;
        const px = x + offset + Math.cos(a) * r * 0.92;
        const py = y + Math.sin(a) * r * 0.92;
        if (i === 0) ctx.moveTo(px, py);
        else ctx.lineTo(px, py);
      }
      ctx.closePath();
      ctx.stroke();
    }
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(4, 1.5);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

export function createTireTreadTexture(): THREE.CanvasTexture {
  const size = 128;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;
  ctx.fillStyle = '#555555';
  ctx.fillRect(0, 0, size, size);

  ctx.strokeStyle = '#151515';
  ctx.lineWidth = 5;
  for (let x = 22; x < size; x += 28) {
    ctx.beginPath();
    ctx.moveTo(x, 0);
    ctx.lineTo(x, size);
    ctx.stroke();
  }
  ctx.lineWidth = 4;
  for (let y = 0; y < size; y += 22) {
    ctx.beginPath();
    ctx.moveTo(0, y);
    ctx.lineTo(size * 0.5, y + 14);
    ctx.lineTo(size, y);
    ctx.stroke();
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(1, 5);
  return tex;
}


export function createLicensePlateTexture(plateText: string): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 64;
  const ctx = canvas.getContext('2d')!;
  ctx.fillStyle = '#090e1a';
  ctx.fillRect(0, 0, 256, 64);
  ctx.strokeStyle = '#38bdf8';
  ctx.lineWidth = 4;
  ctx.strokeRect(4, 4, 248, 56);
  ctx.fillStyle = '#f8fafc';
  ctx.font = 'bold 34px monospace';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText((plateText || 'VESPER').toUpperCase().slice(0, 9), 128, 34);
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

export function createLiveryTexture(baseColor: string, decals: VinylDecal[]): THREE.CanvasTexture {
  const size = 512;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;
  ctx.fillStyle = baseColor;
  ctx.fillRect(0, 0, size, size);

  for (const d of decals) {
    ctx.save();
    const cx = (d.x * 0.5 + 0.5) * size;
    const cy = (d.y * 0.5 + 0.5) * size;
    ctx.translate(cx, cy);
    ctx.rotate((d.rotation * Math.PI) / 180);
    ctx.scale(d.scale, d.scale);
    ctx.fillStyle = d.color;

    if (d.type === 'stripe') {
      ctx.fillRect(-36, -size, 72, size * 2);
    } else if (d.type === 'circle') {
      ctx.beginPath();
      ctx.arc(0, 0, 58, 0, Math.PI * 2);
      ctx.fill();
    } else if (d.type === 'diamond') {
      ctx.beginPath();
      ctx.moveTo(0, -68);
      ctx.lineTo(68, 0);
      ctx.lineTo(0, 68);
      ctx.lineTo(-68, 0);
      ctx.closePath();
      ctx.fill();
    } else if (d.type === 'triangle') {
      ctx.beginPath();
      ctx.moveTo(0, -64);
      ctx.lineTo(64, 52);
      ctx.lineTo(-64, 52);
      ctx.closePath();
      ctx.fill();
    } else if (d.type === 'chevron') {
      ctx.beginPath();
      ctx.moveTo(-70, 20);
      ctx.lineTo(0, -48);
      ctx.lineTo(70, 20);
      ctx.lineTo(48, 42);
      ctx.lineTo(0, -8);
      ctx.lineTo(-48, 42);
      ctx.closePath();
      ctx.fill();
    } else if (d.type === 'text') {
      ctx.font = 'bold 54px sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText((d.text || 'NIGHTLINE').toUpperCase().slice(0, 12), 0, 0);
    }
    ctx.restore();
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}


export function createCarPanelBumpTexture(): THREE.CanvasTexture {
  const size = 512;
  const rand = createSeededRand(3341);
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;
  ctx.fillStyle = '#808080';
  ctx.fillRect(0, 0, size, size);

  // Extremely subtle metallic flake micro-relief
  for (let i = 0; i < 6500; i++) {
    const v = 124 + Math.floor(rand() * 8);
    ctx.fillStyle = `rgb(${v},${v},${v})`;
    ctx.fillRect(rand() * size, rand() * size, 1, 1);
  }

  // Delicate automotive panel shutlines (never harsh black stripes)
  ctx.strokeStyle = '#626262';
  ctx.lineWidth = 1.2;
  ctx.beginPath();
  ctx.moveTo(0, size * 0.34);
  ctx.lineTo(size, size * 0.34);
  ctx.moveTo(0, size * 0.66);
  ctx.lineTo(size, size * 0.66);
  ctx.moveTo(size * 0.25, size * 0.34);
  ctx.lineTo(size * 0.25, size * 0.66);
  ctx.moveTo(size * 0.75, size * 0.34);
  ctx.lineTo(size * 0.75, size * 0.66);
  ctx.stroke();

  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  return tex;
}




