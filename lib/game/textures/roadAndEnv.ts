import * as THREE from 'three';
import { createSeededRand } from '@/lib/game/textures/cache';

export function createAsphaltTextures(maxAniso: number): {
  map: THREE.CanvasTexture;
  roughnessMap: THREE.CanvasTexture;
  bumpMap: THREE.CanvasTexture;
} {
  const size = 1024;
  const rand = createSeededRand(40499);

  // Albedo canvas
  const colorCanvas = document.createElement('canvas');
  colorCanvas.width = size;
  colorCanvas.height = size;
  const ctx = colorCanvas.getContext('2d')!;

  ctx.fillStyle = '#0e1013';
  ctx.fillRect(0, 0, size, size);

  // Subtle tonal asphalt patches (older vs resurfaced bitumen)
  for (let i = 0; i < 24; i++) {
    const px = rand() * size;
    const py = rand() * size;
    const rad = 80 + rand() * 180;
    const grad = ctx.createRadialGradient(px, py, 10, px, py, rad);
    const v = 9 + Math.floor(rand() * 14);
    grad.addColorStop(0, `rgba(${v},${v + 1},${v + 2},0.48)`);
    grad.addColorStop(1, 'rgba(14,16,19,0)');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, size, size);
  }

  // Dense fine stone aggregate grain
  for (let i = 0; i < 28000; i++) {
    const x = rand() * size;
    const y = rand() * size;
    const v = 12 + Math.floor(rand() * 24);
    const s = rand() > 0.72 ? 2 : 1;
    ctx.fillStyle = `rgb(${v},${v + 1},${v + 2})`;
    ctx.fillRect(x, y, s, s);
  }

  // Dark polished tire-wear tracks in all 4 lanes
  const trackCenters = [0.16, 0.34, 0.66, 0.84];
  for (const tc of trackCenters) {
    const g = ctx.createLinearGradient(size * (tc - 0.06), 0, size * (tc + 0.06), 0);
    g.addColorStop(0, 'rgba(2,4,8,0)');
    g.addColorStop(0.5, 'rgba(2,4,9,0.58)');
    g.addColorStop(1, 'rgba(2,4,8,0)');
    ctx.fillStyle = g;
    ctx.fillRect(size * (tc - 0.06), 0, size * 0.12, size);
  }

  // Organic subtle tar-sealed cracks
  ctx.strokeStyle = 'rgba(2, 4, 8, 0.72)';
  ctx.lineWidth = 2;
  for (let c = 0; c < 10; c++) {
    let cx = rand() * size;
    let cy = rand() * size;
    ctx.beginPath();
    ctx.moveTo(cx, cy);
    for (let s = 0; s < 14; s++) {
      cx += (rand() - 0.5) * 44;
      cy += rand() * 38;
      ctx.lineTo(cx, cy);
    }
    ctx.stroke();
  }

  // Crisp edge curb white shoulder lines with slight tire weathering
  ctx.fillStyle = 'rgba(226, 232, 240, 0.68)';
  ctx.fillRect(24, 0, 12, size);
  ctx.fillRect(size - 36, 0, 12, size);

  // Double reflective amber centerlines
  ctx.fillStyle = 'rgba(245, 158, 11, 0.92)';
  ctx.fillRect(size * 0.5 - 14, 0, 8, size);
  ctx.fillRect(size * 0.5 + 6, 0, 8, size);

  // Dashed lane divider stripes
  ctx.fillStyle = 'rgba(226, 232, 240, 0.52)';
  for (let y = 0; y < size; y += 192) {
    ctx.fillRect(size * 0.25 - 4, y + 20, 8, 92);
    ctx.fillRect(size * 0.75 - 4, y + 20, 8, 92);
  }

  // Subtle cat's-eye reflector studs along center
  ctx.fillStyle = '#fbbf24';
  for (let y = 64; y < size; y += 256) {
    ctx.fillRect(size * 0.5 - 3, y, 6, 8);
  }

  const map = new THREE.CanvasTexture(colorCanvas);
  map.wrapS = THREE.RepeatWrapping;
  map.wrapT = THREE.RepeatWrapping;
  map.colorSpace = THREE.SRGBColorSpace;
  map.anisotropy = Math.min(8, maxAniso);

  // Roughness map: organic wet puddles (dark = smooth mirror reflection, light = damp matte asphalt)
  const rSize = 512;
  const roughCanvas = document.createElement('canvas');
  roughCanvas.width = rSize;
  roughCanvas.height = rSize;
  const rctx = roughCanvas.getContext('2d')!;
  rctx.fillStyle = '#d4d4d4';
  rctx.fillRect(0, 0, rSize, rSize);

  // Slight polish in tire tracks
  for (const tc of trackCenters) {
    const g = rctx.createLinearGradient(rSize * (tc - 0.07), 0, rSize * (tc + 0.07), 0);
    g.addColorStop(0, 'rgba(130,130,130,0)');
    g.addColorStop(0.5, 'rgba(85,85,85,0.65)');
    g.addColorStop(1, 'rgba(130,130,130,0)');
    rctx.fillStyle = g;
    rctx.fillRect(rSize * (tc - 0.07), 0, rSize * 0.14, rSize);
  }

  // Organic rain puddles catching neon lights
  for (let i = 0; i < 65; i++) {
    const px = rand() * rSize;
    const py = rand() * rSize;
    const rx = 22 + rand() * 68;
    const ry = 28 + rand() * 92;
    rctx.save();
    rctx.translate(px, py);
    rctx.scale(1, ry / rx);
    const grad = rctx.createRadialGradient(0, 0, rx * 0.08, 0, 0, rx);
    grad.addColorStop(0, 'rgba(16,16,16,0.92)');
    grad.addColorStop(0.55, 'rgba(42,42,42,0.58)');
    grad.addColorStop(1, 'rgba(212,212,212,0)');
    rctx.fillStyle = grad;
    rctx.beginPath();
    rctx.arc(0, 0, rx, 0, Math.PI * 2);
    rctx.fill();
    rctx.restore();
  }

  const roughnessMap = new THREE.CanvasTexture(roughCanvas);
  roughnessMap.wrapS = THREE.RepeatWrapping;
  roughnessMap.wrapT = THREE.RepeatWrapping;
  roughnessMap.anisotropy = Math.min(8, maxAniso);

  // Bump map for micro aggregate relief
  const bSize = 512;
  const bumpCanvas = document.createElement('canvas');
  bumpCanvas.width = bSize;
  bumpCanvas.height = bSize;
  const bctx = bumpCanvas.getContext('2d')!;
  bctx.fillStyle = '#808080';
  bctx.fillRect(0, 0, bSize, bSize);
  for (let i = 0; i < 18000; i++) {
    const v = 90 + Math.floor(rand() * 80);
    bctx.fillStyle = `rgb(${v},${v},${v})`;
    bctx.fillRect(rand() * bSize, rand() * bSize, 2, 2);
  }
  const bumpMap = new THREE.CanvasTexture(bumpCanvas);
  bumpMap.wrapS = THREE.RepeatWrapping;
  bumpMap.wrapT = THREE.RepeatWrapping;
  bumpMap.anisotropy = Math.min(4, maxAniso);

  return { map, roughnessMap, bumpMap };
}

export function createSidewalkTexture(): THREE.CanvasTexture {
  const size = 256;
  const rand = createSeededRand(777);
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;

  ctx.fillStyle = '#181e29';
  ctx.fillRect(0, 0, size, size);

  for (let i = 0; i < 4000; i++) {
    const v = 22 + Math.floor(rand() * 18);
    ctx.fillStyle = `rgb(${v},${v + 3},${v + 7})`;
    ctx.fillRect(rand() * size, rand() * size, 2, 2);
  }

  ctx.strokeStyle = 'rgba(5, 8, 14, 0.72)';
  ctx.lineWidth = 3;
  for (let i = 0; i <= size; i += 64) {
    ctx.beginPath();
    ctx.moveTo(i, 0);
    ctx.lineTo(i, size);
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(0, i);
    ctx.lineTo(size, i);
    ctx.stroke();
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(8, 8);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}


export function createGarageFloorTexture(): THREE.CanvasTexture {
  const size = 512;
  const rand = createSeededRand(999);
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;

  ctx.fillStyle = '#1b222e';
  ctx.fillRect(0, 0, size, size);

  // Polished epoxy concrete micro-aggregate
  for (let i = 0; i < 8500; i++) {
    const v = 24 + Math.floor(rand() * 24);
    ctx.fillStyle = `rgb(${v},${v + 4},${v + 9})`;
    ctx.fillRect(rand() * size, rand() * size, 2, 2);
  }

  // Subtle worn dark concrete panel shading
  for (let py = 0; py < size; py += 128) {
    for (let px = 0; px < size; px += 128) {
      const shade = rand() * 0.08;
      ctx.fillStyle = rand() > 0.5 ? `rgba(255,255,255,${shade})` : `rgba(0,0,0,${shade})`;
      ctx.fillRect(px, py, 128, 128);
    }
  }

  // Clean architectural tile expansion joints
  ctx.strokeStyle = 'rgba(148, 163, 184, 0.24)';
  ctx.lineWidth = 2;
  for (let i = 0; i <= size; i += 64) {
    ctx.beginPath();
    ctx.moveTo(i, 0);
    ctx.lineTo(i, size);
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(0, i);
    ctx.lineTo(size, i);
    ctx.stroke();
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(8, 8);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}


export function createLeafClusterTexture(): THREE.CanvasTexture {
  const size = 256;
  const rand = createSeededRand(5519);
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;
  ctx.clearRect(0, 0, size, size);

  // Draw 48 overlapping natural botanical leaves radiating from twig center
  const cx = size / 2;
  const cy = size / 2;
  const leafColors = ['#2d5a2e', '#387035', '#46823b', '#569445', '#274d28', '#63a14c'];
  for (let i = 0; i < 48; i++) {
    const a = rand() * Math.PI * 2;
    const dist = Math.pow(rand(), 0.65) * 92;
    const lx = cx + Math.cos(a) * dist;
    const ly = cy + Math.sin(a) * dist;
    const lw = 18 + rand() * 18;
    const lh = 9 + rand() * 9;

    ctx.save();
    ctx.translate(lx, ly);
    ctx.rotate(a + (rand() - 0.5) * 1.1);
    ctx.fillStyle = leafColors[i % leafColors.length];
    ctx.beginPath();
    ctx.ellipse(0, 0, lw, lh, 0, 0, Math.PI * 2);
    ctx.fill();
    // Subtle sunlit leaf midrib vein
    ctx.strokeStyle = 'rgba(195, 224, 150, 0.28)';
    ctx.lineWidth = 1.2;
    ctx.beginPath();
    ctx.moveTo(-lw * 0.75, 0);
    ctx.lineTo(lw * 0.75, 0);
    ctx.stroke();
    ctx.restore();
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

export function createBarkTexture(): THREE.CanvasTexture {
  const size = 256;
  const rand = createSeededRand(8123);
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;
  ctx.fillStyle = '#5a4636';
  ctx.fillRect(0, 0, size, size);

  for (let i = 0; i < 180; i++) {
    const x = rand() * size;
    const y = rand() * size;
    ctx.fillStyle = rand() > 0.5 ? 'rgba(32, 22, 16, 0.5)' : 'rgba(115, 92, 74, 0.35)';
    ctx.fillRect(x, y, 2 + rand() * 4, 24 + rand() * 42);
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

