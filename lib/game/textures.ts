import * as THREE from 'three';
import { VinylDecal } from '@/lib/game/types';

function createSeededRand(seed: number): () => number {
  let s = seed >>> 0;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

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

export function createUnderglowTexture(): THREE.CanvasTexture {
  const size = 128;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;
  const grad = ctx.createRadialGradient(size / 2, size / 2, size * 0.05, size / 2, size / 2, size * 0.5);
  grad.addColorStop(0, 'rgba(255,255,255,0.92)');
  grad.addColorStop(0.45, 'rgba(255,255,255,0.34)');
  grad.addColorStop(1, 'rgba(255,255,255,0)');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, size, size);
  return new THREE.CanvasTexture(canvas);
}

export function createHeadlightPoolTexture(): THREE.CanvasTexture {
  const w = 256;
  const h = 256;
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d')!;
  ctx.clearRect(0, 0, w, h);

  // Soft twin feathered elliptical LED projector light pools (zero hard clipped edges)
  for (const cx of [w * 0.34, w * 0.66]) {
    ctx.save();
    ctx.translate(cx, h * 0.72);
    ctx.scale(0.55, 1.0);
    const r = h * 0.52;
    const g = ctx.createRadialGradient(0, r * 0.32, r * 0.04, 0, -r * 0.25, r);
    g.addColorStop(0, 'rgba(255,250,240,0.48)');
    g.addColorStop(0.28, 'rgba(226,238,255,0.22)');
    g.addColorStop(0.65, 'rgba(190,215,245,0.06)');
    g.addColorStop(1, 'rgba(180,205,240,0)');
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.arc(0, -r * 0.2, r, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }

  // Smooth fade-out right at bumper edge and far edge so zero polygon seams appear
  ctx.globalCompositeOperation = 'destination-in';
  const vMask = ctx.createLinearGradient(0, h, 0, 0);
  vMask.addColorStop(0, 'rgba(0,0,0,0)');
  vMask.addColorStop(0.14, 'rgba(0,0,0,1)');
  vMask.addColorStop(0.75, 'rgba(0,0,0,0.65)');
  vMask.addColorStop(1, 'rgba(0,0,0,0)');
  ctx.fillStyle = vMask;
  ctx.fillRect(0, 0, w, h);

  return new THREE.CanvasTexture(canvas);
}

export function createSmokePuffTexture(): THREE.CanvasTexture {
  const size = 128;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;
  ctx.clearRect(0, 0, size, size);

  const puffs = [
    [64, 64, 54, 0.55],
    [46, 56, 36, 0.35],
    [82, 58, 34, 0.32],
    [60, 44, 32, 0.28],
    [70, 80, 34, 0.3],
  ];
  for (const [x, y, r, a] of puffs) {
    const grad = ctx.createRadialGradient(x, y, 2, x, y, r);
    grad.addColorStop(0, `rgba(255,255,255,${a})`);
    grad.addColorStop(0.5, `rgba(220,232,245,${a * 0.48})`);
    grad.addColorStop(1, 'rgba(200,215,235,0)');
    ctx.fillStyle = grad;
    ctx.beginPath();
    ctx.arc(x, y, r, 0, Math.PI * 2);
    ctx.fill();
  }
  return new THREE.CanvasTexture(canvas);
}

export function createBuildingFacadeTextures(
  baseHex: string,
  windowAccent: string,
  seed = 1,
): {
  map: THREE.CanvasTexture;
  emissiveMap: THREE.CanvasTexture;
  roughnessMap: THREE.CanvasTexture;
} {
  const w = 512;
  const h = 1024;
  const rand = createSeededRand(seed * 9301 + 49297);

  const cMap = document.createElement('canvas');
  cMap.width = w;
  cMap.height = h;
  const ctx = cMap.getContext('2d')!;

  const cEmi = document.createElement('canvas');
  cEmi.width = w;
  cEmi.height = h;
  const ectx = cEmi.getContext('2d')!;

  const cRough = document.createElement('canvas');
  cRough.width = w;
  cRough.height = h;
  const rctx = cRough.getContext('2d')!;

  ctx.fillStyle = baseHex;
  ctx.fillRect(0, 0, w, h);

  ectx.fillStyle = '#000000';
  ectx.fillRect(0, 0, w, h);

  // Concrete / aluminum spandrels are matte
  rctx.fillStyle = '#cfcfcf';
  rctx.fillRect(0, 0, w, h);

  // Curtain-wall architectural bays
  const bayW = 32;
  const floorH = 28;
  for (let y = 16; y < h - 16; y += floorH) {
    // Deep spandrel slab band
    ctx.fillStyle = 'rgba(0, 0, 0, 0.35)';
    ctx.fillRect(0, y + floorH - 9, w, 9);

    const floorLitBias = rand() * 0.42 + 0.12;
    const isMechanicalFloor = y > h * 0.12 && rand() < 0.06;

    for (let x = 6; x < w - 6; x += bayW) {
      const winW = bayW - 6;
      const winH = floorH - 11;

      // Glass panes have low roughness (glossy reflective night curtain wall)
      rctx.fillStyle = '#242424';
      rctx.fillRect(x, y, winW, winH);

      if (isMechanicalFloor) {
        ctx.fillStyle = '#0a0f19';
        ctx.fillRect(x, y, winW, winH);
        continue;
      }

      const r = rand();
      if (r < floorLitBias) {
        const tint =
          r < 0.06
            ? windowAccent
            : r < 0.24
              ? '#ffedd5'
              : r < 0.36
                ? '#fed7aa'
                : '#dbeafe';
        const intensity = 0.28 + rand() * 0.56;

        // Subtle interior ceiling gradient inside window
        const wg = ctx.createLinearGradient(0, y, 0, y + winH);
        wg.addColorStop(0, tint);
        wg.addColorStop(0.55, tint);
        wg.addColorStop(1, '#0d1526');
        ctx.globalAlpha = intensity;
        ctx.fillStyle = wg;
        ctx.fillRect(x, y, winW, winH);
        ctx.globalAlpha = 1;

        // Selective emissive map so lit interiors bloom subtly without lighting dark concrete
        const eg = ectx.createLinearGradient(0, y, 0, y + winH);
        eg.addColorStop(0, tint);
        eg.addColorStop(0.7, tint);
        eg.addColorStop(1, '#000000');
        ectx.globalAlpha = intensity * 0.85;
        ectx.fillStyle = eg;
        ectx.fillRect(x, y, winW, winH);
        ectx.globalAlpha = 1;

        // Occasional window blinds / desk silhouette bar
        if (rand() < 0.45) {
          ctx.fillStyle = 'rgba(8,12,20,0.48)';
          ctx.fillRect(x, y + winH * 0.62, winW, winH * 0.38);
          ectx.fillStyle = 'rgba(0,0,0,0.68)';
          ectx.fillRect(x, y + winH * 0.62, winW, winH * 0.38);
        }
      } else {
        // Dark reflective unlit window glass
        const dg = ctx.createLinearGradient(x, y, x + winW, y + winH);
        dg.addColorStop(0, '#0a1222');
        dg.addColorStop(1, '#040812');
        ctx.fillStyle = dg;
        ctx.fillRect(x, y, winW, winH);
      }

      // Fine inner mullion divider
      ctx.fillStyle = 'rgba(6, 10, 18, 0.72)';
      ctx.fillRect(x + winW * 0.5 - 1, y, 2, winH);
    }
  }

  // Vertical structural aluminum piers every 4 bays
  ctx.fillStyle = 'rgba(20, 28, 42, 0.88)';
  for (let x = 0; x < w; x += bayW * 4) {
    ctx.fillRect(x - 2, 0, 5, h);
    rctx.fillStyle = '#999999';
    rctx.fillRect(x - 2, 0, 5, h);
  }

  // Crisp glowing architectural crown band
  ctx.fillStyle = windowAccent;
  ctx.fillRect(0, 6, w, 6);
  ectx.fillStyle = windowAccent;
  ectx.fillRect(0, 6, w, 6);

  const map = new THREE.CanvasTexture(cMap);
  map.wrapS = THREE.RepeatWrapping;
  map.wrapT = THREE.RepeatWrapping;
  map.colorSpace = THREE.SRGBColorSpace;

  const emissiveMap = new THREE.CanvasTexture(cEmi);
  emissiveMap.wrapS = THREE.RepeatWrapping;
  emissiveMap.wrapT = THREE.RepeatWrapping;
  emissiveMap.colorSpace = THREE.SRGBColorSpace;

  const roughnessMap = new THREE.CanvasTexture(cRough);
  roughnessMap.wrapS = THREE.RepeatWrapping;
  roughnessMap.wrapT = THREE.RepeatWrapping;

  return { map, emissiveMap, roughnessMap };
}

export function createBillboardTexture(
  title: string,
  subtitle: string,
  accent: string,
  bg = '#050812',
): THREE.CanvasTexture {
  const w = 1024;
  const h = 340;
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d')!;

  const grad = ctx.createLinearGradient(0, 0, w, h);
  grad.addColorStop(0, bg);
  grad.addColorStop(1, '#091122');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, w, h);

  // Subtle diagonal architectural sweep
  ctx.fillStyle = accent;
  ctx.globalAlpha = 0.16;
  ctx.beginPath();
  ctx.moveTo(w * 0.64, 0);
  ctx.lineTo(w * 0.88, 0);
  ctx.lineTo(w * 0.72, h);
  ctx.lineTo(w * 0.48, h);
  ctx.closePath();
  ctx.fill();
  ctx.globalAlpha = 1;

  // LED dot-matrix horizontal scanlines
  ctx.fillStyle = 'rgba(0,0,0,0.2)';
  for (let y = 0; y < h; y += 6) {
    ctx.fillRect(0, y, w, 2);
  }

  // Sharp glowing border frame
  ctx.strokeStyle = accent;
  ctx.lineWidth = 10;
  ctx.strokeRect(14, 14, w - 28, h - 28);

  // Generous centered text layout so zero letters ever clip
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillStyle = '#f8fafc';
  ctx.font = 'bold 98px sans-serif';
  ctx.shadowColor = accent;
  ctx.shadowBlur = 22;
  ctx.fillText(title, w / 2, h * 0.42);

  ctx.shadowBlur = 0;
  ctx.fillStyle = accent;
  ctx.font = 'bold 40px sans-serif';
  ctx.fillText(subtitle, w / 2, h * 0.72);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

export function createContactShadowTexture(): THREE.CanvasTexture {
  const size = 128;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;
  const grad = ctx.createRadialGradient(size / 2, size / 2, size * 0.12, size / 2, size / 2, size * 0.49);
  grad.addColorStop(0, 'rgba(0, 0, 0, 0.94)');
  grad.addColorStop(0.62, 'rgba(0, 0, 0, 0.48)');
  grad.addColorStop(1, 'rgba(0, 0, 0, 0)');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, size, size);
  return new THREE.CanvasTexture(canvas);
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

export function createGarageFloorTexture(): THREE.CanvasTexture {
  const size = 512;
  const rand = createSeededRand(999);
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;

  ctx.fillStyle = '#090d16';
  ctx.fillRect(0, 0, size, size);

  // Brushed dark concrete micro-speckle
  for (let i = 0; i < 6500; i++) {
    const v = 10 + Math.floor(rand() * 14);
    ctx.fillStyle = `rgb(${v},${v + 2},${v + 6})`;
    ctx.fillRect(rand() * size, rand() * size, 2, 2);
  }

  ctx.strokeStyle = 'rgba(148, 163, 184, 0.14)';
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
