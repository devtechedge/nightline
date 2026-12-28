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
  bumpMap: THREE.CanvasTexture;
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

  const cBump = document.createElement('canvas');
  cBump.width = w;
  cBump.height = h;
  const bctx = cBump.getContext('2d')!;

  // Base architectural cladding with subtle concrete/anodized aluminum grain
  ctx.fillStyle = baseHex;
  ctx.fillRect(0, 0, w, h);
  for (let i = 0; i < 6500; i++) {
    const shade = rand() > 0.5 ? 'rgba(255,255,255,0.03)' : 'rgba(0,0,0,0.05)';
    ctx.fillStyle = shade;
    ctx.fillRect(rand() * w, rand() * h, 3, 2);
  }

  ectx.fillStyle = '#000000';
  ectx.fillRect(0, 0, w, h);

  // Structural spandrels & piers are matte aluminum/concrete
  rctx.fillStyle = '#d4d4d4';
  rctx.fillRect(0, 0, w, h);

  // Raised spandrels & mullions in bumpMap (light = raised, dark = recessed glass!)
  bctx.fillStyle = '#d8d8d8';
  bctx.fillRect(0, 0, w, h);

  // Subtle vertical exterior sky-reflection gradient across entire facade
  const facadeGrad = ctx.createLinearGradient(0, 0, 0, h);
  facadeGrad.addColorStop(0, 'rgba(148, 163, 184, 0.14)');
  facadeGrad.addColorStop(0.5, 'rgba(30, 41, 59, 0.06)');
  facadeGrad.addColorStop(1, 'rgba(15, 23, 42, 0.22)');
  ctx.fillStyle = facadeGrad;
  ctx.fillRect(0, 0, w, h);

  // Architectural curtain-wall bay grid
  const bayW = 32;
  const floorH = 24;
  let floorIdx = 0;
  for (let y = 12; y < h - 12; y += floorH) {
    floorIdx += 1;
    const isMechanicalFloor = floorIdx > 3 && floorIdx % 13 === 0;

    // Deep precast architectural spandrel cornice shadow line
    ctx.fillStyle = 'rgba(0, 0, 0, 0.48)';
    ctx.fillRect(0, y + floorH - 7, w, 7);
    ctx.fillStyle = 'rgba(148, 163, 184, 0.14)';
    ctx.fillRect(0, y + floorH - 8, w, 1);

    // Occasional office suite lighting (clusters of neighboring windows lit together like real floors!)
    const suiteLitRoll = rand();
    const floorLitBase = isMechanicalFloor ? 0 : suiteLitRoll < 0.24 ? 0.62 : suiteLitRoll < 0.58 ? 0.24 : 0.08;
    let suiteLit = false;
    let suiteRemaining = 0;
    let suiteColor = '#ffe4b5';

    for (let x = 4; x < w - 4; x += bayW) {
      const winW = bayW - 5;
      const winH = floorH - 8;

      // Recessed glossy reflective glass bay in roughness + bump maps
      rctx.fillStyle = '#181818';
      rctx.fillRect(x, y, winW, winH);
      bctx.fillStyle = '#383838';
      bctx.fillRect(x, y, winW, winH);

      if (isMechanicalFloor) {
        // Louvered dark HVAC intake slats
        ctx.fillStyle = '#0c1118';
        ctx.fillRect(x, y, winW, winH);
        ctx.fillStyle = 'rgba(100, 116, 139, 0.18)';
        for (let ly = y + 2; ly < y + winH; ly += 4) {
          ctx.fillRect(x, ly, winW, 1);
        }
        continue;
      }

      if (suiteRemaining <= 0) {
        suiteLit = rand() < floorLitBase;
        suiteRemaining = 2 + Math.floor(rand() * 4);
        const cr = rand();
        suiteColor =
          cr < 0.05
            ? windowAccent
            : cr < 0.52
              ? '#ffdfb0'
              : cr < 0.78
                ? '#fce8cf'
                : cr < 0.92
                  ? '#dbeafe'
                  : '#fef3c7';
      }
      suiteRemaining -= 1;

      if (suiteLit && rand() > 0.15) {
        const intensity = 0.22 + rand() * 0.42;

        // Realistic interior depth: bright fluorescent/tungsten ceiling fading down past furniture
        const wg = ctx.createLinearGradient(0, y, 0, y + winH);
        wg.addColorStop(0, suiteColor);
        wg.addColorStop(0.45, suiteColor);
        wg.addColorStop(0.88, '#1e2430');
        wg.addColorStop(1, '#0b0f17');
        ctx.globalAlpha = intensity;
        ctx.fillStyle = wg;
        ctx.fillRect(x, y, winW, winH);
        ctx.globalAlpha = 1;

        const eg = ectx.createLinearGradient(0, y, 0, y + winH);
        eg.addColorStop(0, suiteColor);
        eg.addColorStop(0.58, suiteColor);
        eg.addColorStop(1, '#000000');
        ectx.globalAlpha = intensity * 0.72;
        ectx.fillStyle = eg;
        ectx.fillRect(x, y, winW, winH);
        ectx.globalAlpha = 1;

        // Interior horizontal Venetian blinds or office desk silhouettes
        const bRoll = rand();
        if (bRoll < 0.35) {
          ctx.fillStyle = 'rgba(10,14,22,0.52)';
          ctx.fillRect(x, y, winW, winH * (0.28 + rand() * 0.25));
          ectx.fillStyle = 'rgba(0,0,0,0.65)';
          ectx.fillRect(x, y, winW, winH * 0.42);
        } else if (bRoll < 0.65) {
          ctx.fillStyle = 'rgba(8,10,16,0.55)';
          ctx.fillRect(x, y + winH * 0.66, winW, winH * 0.34);
          ectx.fillStyle = 'rgba(0,0,0,0.72)';
          ectx.fillRect(x, y + winH * 0.66, winW, winH * 0.34);
        }
      } else {
        // Dark reflective sky-tinted architectural glass bay
        const dg = ctx.createLinearGradient(x, y, x + winW, y + winH);
        const hTint = 1 - y / h;
        const rBase = Math.round(14 + hTint * 16);
        const gBase = Math.round(22 + hTint * 24);
        const bBase = Math.round(36 + hTint * 34);
        dg.addColorStop(0, `rgb(${rBase + 8},${gBase + 10},${bBase + 14})`);
        dg.addColorStop(1, `rgb(${Math.max(6, rBase - 6)},${Math.max(10, gBase - 6)},${Math.max(16, bBase - 8)})`);
        ctx.fillStyle = dg;
        ctx.fillRect(x, y, winW, winH);
      }

      // Fine vertical anodized inner glass mullion
      ctx.fillStyle = 'rgba(10, 14, 22, 0.85)';
      ctx.fillRect(x + winW * 0.5 - 1, y, 2, winH);
      bctx.fillStyle = '#c8c8c8';
      bctx.fillRect(x + winW * 0.5 - 1, y, 2, winH);
    }
  }

  // Prominent vertical structural aluminum pilasters every 4 bays
  for (let x = 0; x < w; x += bayW * 4) {
    ctx.fillStyle = 'rgba(30, 38, 52, 0.92)';
    ctx.fillRect(x - 3, 0, 6, h);
    ctx.fillStyle = 'rgba(148, 163, 184, 0.16)';
    ctx.fillRect(x - 1, 0, 1, h);
    rctx.fillStyle = '#888888';
    rctx.fillRect(x - 3, 0, 6, h);
    bctx.fillStyle = '#ffffff';
    bctx.fillRect(x - 3, 0, 6, h);
  }

  // Subtle architectural cornice top band (clean instead of garish neon barcode)
  ctx.fillStyle = windowAccent;
  ctx.globalAlpha = 0.55;
  ctx.fillRect(0, 4, w, 4);
  ctx.globalAlpha = 1;
  ectx.fillStyle = windowAccent;
  ectx.globalAlpha = 0.65;
  ectx.fillRect(0, 4, w, 4);
  ectx.globalAlpha = 1;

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

  const bumpMap = new THREE.CanvasTexture(cBump);
  bumpMap.wrapS = THREE.RepeatWrapping;
  bumpMap.wrapT = THREE.RepeatWrapping;

  return { map, emissiveMap, roughnessMap, bumpMap };
}

export function createStorefrontTexture(accentHex = '#f59e0b', seed = 7): {
  map: THREE.CanvasTexture;
  emissiveMap: THREE.CanvasTexture;
} {
  const w = 512;
  const h = 128;
  const rand = createSeededRand(seed * 4129 + 131);

  const cMap = document.createElement('canvas');
  cMap.width = w;
  cMap.height = h;
  const ctx = cMap.getContext('2d')!;

  const cEmi = document.createElement('canvas');
  cEmi.width = w;
  cEmi.height = h;
  const ectx = cEmi.getContext('2d')!;

  ctx.fillStyle = '#141922';
  ctx.fillRect(0, 0, w, h);
  ectx.fillStyle = '#000000';
  ectx.fillRect(0, 0, w, h);

  // Granite colonnade pilasters + recessed glowing ground-floor retail shop windows
  const shopCount = 4;
  const shopW = w / shopCount;
  for (let i = 0; i < shopCount; i++) {
    const sx = i * shopW + 10;
    const sw = shopW - 20;
    const isLit = rand() > 0.22;
    const col = i % 3 === 0 ? '#ffe0b2' : i % 3 === 1 ? '#f8e8d0' : '#bae6fd';

    // Fascia sign band above storefront glass
    ctx.fillStyle = isLit ? (i % 2 === 0 ? accentHex : '#1e293b') : '#0f141d';
    ctx.fillRect(sx, 14, sw, 20);
    if (isLit && i % 2 === 0) {
      ectx.fillStyle = accentHex;
      ectx.globalAlpha = 0.72;
      ectx.fillRect(sx + 6, 17, sw - 12, 14);
      ectx.globalAlpha = 1;
    }
    // Shop logo bar
    ctx.fillStyle = 'rgba(255,255,255,0.75)';
    ctx.fillRect(sx + 16, 21, sw * 0.55, 6);

    // Tall ground-floor glass window display
    const wy = 42;
    const wh = 76;
    if (isLit) {
      const wg = ctx.createLinearGradient(0, wy, 0, wy + wh);
      wg.addColorStop(0, col);
      wg.addColorStop(0.55, col);
      wg.addColorStop(1, '#272b36');
      ctx.globalAlpha = 0.68;
      ctx.fillStyle = wg;
      ctx.fillRect(sx, wy, sw, wh);
      ctx.globalAlpha = 1;

      const eg = ectx.createLinearGradient(0, wy, 0, wy + wh);
      eg.addColorStop(0, col);
      eg.addColorStop(0.7, col);
      eg.addColorStop(1, '#11151d');
      ectx.globalAlpha = 0.45;
      ectx.fillStyle = eg;
      ectx.fillRect(sx, wy, sw, wh);
      ectx.globalAlpha = 1;
    } else {
      ctx.fillStyle = '#0c121d';
      ctx.fillRect(sx, wy, sw, wh);
    }

    // Storefront vertical mullions & doorway frame
    ctx.fillStyle = '#11151d';
    ctx.fillRect(sx + sw * 0.34, wy, 3, wh);
    ctx.fillRect(sx + sw * 0.66, wy, 3, wh);
    ctx.fillRect(sx, wy + wh * 0.25, sw, 2);
  }

  const map = new THREE.CanvasTexture(cMap);
  map.wrapS = THREE.RepeatWrapping;
  map.wrapT = THREE.ClampToEdgeWrapping;
  map.colorSpace = THREE.SRGBColorSpace;

  const emissiveMap = new THREE.CanvasTexture(cEmi);
  emissiveMap.wrapS = THREE.RepeatWrapping;
  emissiveMap.wrapT = THREE.ClampToEdgeWrapping;
  emissiveMap.colorSpace = THREE.SRGBColorSpace;

  return { map, emissiveMap };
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

export function createLampHaloTexture(): THREE.CanvasTexture {
  const size = 128;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;
  const grad = ctx.createRadialGradient(size / 2, size / 2, 1, size / 2, size / 2, size / 2);
  grad.addColorStop(0, 'rgba(255, 255, 255, 1.0)');
  grad.addColorStop(0.18, 'rgba(255, 255, 255, 0.65)');
  grad.addColorStop(0.45, 'rgba(255, 255, 255, 0.18)');
  grad.addColorStop(1, 'rgba(255, 255, 255, 0.0)');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, size, size);
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

export function createLightShaftTexture(): THREE.CanvasTexture {
  const w = 128;
  const h = 256;
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d')!;
  // Vertical atmospheric fade (strong near bulb top, smoothly fading out toward road)
  const vGrad = ctx.createLinearGradient(0, 0, 0, h);
  vGrad.addColorStop(0, 'rgba(255,255,255,0.42)');
  vGrad.addColorStop(0.22, 'rgba(255,255,255,0.16)');
  vGrad.addColorStop(0.65, 'rgba(255,255,255,0.04)');
  vGrad.addColorStop(1, 'rgba(255,255,255,0.0)');
  ctx.fillStyle = vGrad;
  ctx.fillRect(0, 0, w, h);

  // Multiply soft horizontal bell-curve mask so zero sharp triangle side edges exist
  ctx.globalCompositeOperation = 'destination-in';
  const hGrad = ctx.createLinearGradient(0, 0, w, 0);
  hGrad.addColorStop(0, 'rgba(0,0,0,0)');
  hGrad.addColorStop(0.26, 'rgba(0,0,0,0.55)');
  hGrad.addColorStop(0.5, 'rgba(0,0,0,1)');
  hGrad.addColorStop(0.74, 'rgba(0,0,0,0.55)');
  hGrad.addColorStop(1, 'rgba(0,0,0,0)');
  ctx.fillStyle = hGrad;
  ctx.fillRect(0, 0, w, h);
  ctx.globalCompositeOperation = 'source-over';

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

export function createBrandLogoTexture(manufacturer: string, accentHex = '#22d3ee'): THREE.CanvasTexture {
  const size = 256;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;
  const m = manufacturer.toLowerCase();
  const cx = size / 2;
  const cy = size / 2;

  ctx.clearRect(0, 0, size, size);

  // Outer metallic chrome bezel ring / shield
  const chrome = ctx.createLinearGradient(0, 0, size, size);
  chrome.addColorStop(0, '#f8fafc');
  chrome.addColorStop(0.45, '#94a3b8');
  chrome.addColorStop(0.7, '#e2e8f0');
  chrome.addColorStop(1, '#475569');

  const drawShield = (pad: number) => {
    ctx.beginPath();
    ctx.moveTo(cx, pad);
    ctx.lineTo(size - pad, pad + 32);
    ctx.lineTo(size - pad - 14, size * 0.62);
    ctx.quadraticCurveTo(cx, size - pad + 6, cx, size - pad);
    ctx.quadraticCurveTo(cx, size - pad + 6, pad + 14, size * 0.62);
    ctx.lineTo(pad, pad + 32);
    ctx.closePath();
  };

  if (m.includes('veloce') || m.includes('ironclad') || m.includes('strada') || m.includes('aether')) {
    drawShield(12);
    ctx.fillStyle = chrome;
    ctx.fill();
    drawShield(26);
    ctx.fillStyle = '#0f172a';
    ctx.fill();
  } else {
    ctx.beginPath();
    ctx.arc(cx, cy, 114, 0, Math.PI * 2);
    ctx.fillStyle = chrome;
    ctx.fill();
    ctx.beginPath();
    ctx.arc(cx, cy, 98, 0, Math.PI * 2);
    ctx.fillStyle = '#0c1220';
    ctx.fill();
  }

  ctx.save();
  ctx.translate(cx, cy);
  if (m.includes('kuro')) {
    // Kuro Motors: twin-blade brushed silver wings + cyan core diamond
    ctx.fillStyle = '#e2e8f0';
    ctx.beginPath();
    ctx.moveTo(-76, -12);
    ctx.lineTo(-10, -28);
    ctx.lineTo(-22, 6);
    ctx.lineTo(-68, 12);
    ctx.closePath();
    ctx.fill();
    ctx.beginPath();
    ctx.moveTo(76, -12);
    ctx.lineTo(10, -28);
    ctx.lineTo(22, 6);
    ctx.lineTo(68, 12);
    ctx.closePath();
    ctx.fill();
    ctx.fillStyle = '#22d3ee';
    ctx.beginPath();
    ctx.moveTo(0, -48);
    ctx.lineTo(24, 0);
    ctx.lineTo(0, 48);
    ctx.lineTo(-24, 0);
    ctx.closePath();
    ctx.fill();
  } else if (m.includes('veloce')) {
    // Veloce: Italian gold/amber twin chevron crest
    ctx.fillStyle = '#f59e0b';
    for (const dy of [-22, 16]) {
      ctx.beginPath();
      ctx.moveTo(0, dy - 26);
      ctx.lineTo(54, dy + 22);
      ctx.lineTo(32, dy + 28);
      ctx.lineTo(0, dy - 2);
      ctx.lineTo(-32, dy + 28);
      ctx.lineTo(-54, dy + 22);
      ctx.closePath();
      ctx.fill();
    }
  } else if (m.includes('arashi')) {
    // Arashi Works: triple-rotor crimson/chrome triangle inside roundel
    ctx.strokeStyle = '#e879f9';
    ctx.lineWidth = 14;
    ctx.beginPath();
    ctx.moveTo(0, -64);
    ctx.quadraticCurveTo(62, 16, 48, 48);
    ctx.quadraticCurveTo(0, 62, -48, 48);
    ctx.quadraticCurveTo(-62, 16, 0, -64);
    ctx.closePath();
    ctx.stroke();
    ctx.fillStyle = '#f8fafc';
    ctx.beginPath();
    ctx.arc(0, 12, 22, 0, Math.PI * 2);
    ctx.fill();
  } else if (m.includes('ironclad')) {
    // Ironclad Foundry: bold red/white V8 shield bars
    ctx.fillStyle = '#ef4444';
    ctx.fillRect(-52, -52, 104, 104);
    ctx.fillStyle = '#f8fafc';
    ctx.font = 'bold 74px sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText('V8', 0, 6);
  } else if (m.includes('nordkapp')) {
    // Nordkapp: glacier blue & white compass quadrant roundel
    ctx.beginPath();
    ctx.arc(0, 0, 86, 0, Math.PI);
    ctx.fillStyle = '#0ea5e9';
    ctx.fill();
    ctx.beginPath();
    ctx.arc(0, 0, 86, Math.PI, Math.PI * 2);
    ctx.fillStyle = '#f8fafc';
    ctx.fill();
    ctx.fillStyle = '#0f172a';
    ctx.fillRect(-86, -8, 172, 16);
    ctx.fillRect(-8, -86, 16, 172);
    ctx.fillStyle = '#0ea5e9';
    ctx.beginPath();
    ctx.moveTo(0, -36);
    ctx.lineTo(14, 0);
    ctx.lineTo(0, 36);
    ctx.lineTo(-14, 0);
    ctx.closePath();
    ctx.fill();
  } else if (m.includes('strada')) {
    // Strada Automobili: trident wing crest
    ctx.fillStyle = '#38bdf8';
    ctx.fillRect(-10, -64, 20, 124);
    ctx.beginPath();
    ctx.moveTo(-58, -32);
    ctx.lineTo(-34, -46);
    ctx.lineTo(-34, 18);
    ctx.lineTo(0, 42);
    ctx.lineTo(34, 18);
    ctx.lineTo(34, -46);
    ctx.lineTo(58, -32);
    ctx.lineTo(44, 34);
    ctx.lineTo(0, 66);
    ctx.lineTo(-44, 34);
    ctx.closePath();
    ctx.fill();
  } else if (m.includes('aether')) {
    // Aether Dynamics: split-delta aero crest
    ctx.fillStyle = '#10b981';
    ctx.beginPath();
    ctx.moveTo(0, -66);
    ctx.lineTo(64, 52);
    ctx.lineTo(18, 52);
    ctx.lineTo(0, -14);
    ctx.lineTo(-18, 52);
    ctx.lineTo(-64, 52);
    ctx.closePath();
    ctx.fill();
  } else if (m.includes('solstice')) {
    // Solstice: radiant sunburst apex emblem
    ctx.fillStyle = '#f8fafc';
    for (let i = 0; i < 8; i++) {
      ctx.save();
      ctx.rotate((i / 8) * Math.PI * 2);
      ctx.beginPath();
      ctx.moveTo(-10, -24);
      ctx.lineTo(0, -76);
      ctx.lineTo(10, -24);
      ctx.closePath();
      ctx.fill();
      ctx.restore();
    }
    ctx.fillStyle = accentHex;
    ctx.beginPath();
    ctx.arc(0, 0, 26, 0, Math.PI * 2);
    ctx.fill();
  } else {
    // Vortex / Civic / Meridian / Atlas default crisp triple-bar badge
    ctx.strokeStyle = accentHex;
    ctx.lineWidth = 14;
    ctx.beginPath();
    ctx.moveTo(-54, -28);
    ctx.lineTo(0, 42);
    ctx.lineTo(54, -28);
    ctx.stroke();
    ctx.strokeStyle = '#f8fafc';
    ctx.lineWidth = 10;
    ctx.beginPath();
    ctx.moveTo(-36, -42);
    ctx.lineTo(0, 12);
    ctx.lineTo(36, -42);
    ctx.stroke();
  }
  ctx.restore();

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

export function createBrandWordmarkTexture(manufacturer: string, modelName: string, accentHex = '#22d3ee'): THREE.CanvasTexture {
  const w = 512;
  const h = 96;
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d')!;
  ctx.clearRect(0, 0, w, h);

  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillStyle = '#e2e8f0';
  ctx.font = 'bold 40px sans-serif';
  ctx.fillText(manufacturer.toUpperCase(), w / 2, 34);
  ctx.fillStyle = accentHex;
  ctx.font = '600 22px sans-serif';
  ctx.fillText(modelName.toUpperCase(), w / 2, 72);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

export function createDayFacadeTextures(concreteHex = '#cfd6de', glassHex = '#4f7fae', seed = 17): {
  map: THREE.CanvasTexture;
  roughnessMap: THREE.CanvasTexture;
  bumpMap: THREE.CanvasTexture;
} {
  const w = 512;
  const h = 512;
  const rand = createSeededRand(seed * 6151 + 887);

  const cMap = document.createElement('canvas');
  cMap.width = w;
  cMap.height = h;
  const ctx = cMap.getContext('2d')!;

  const cRough = document.createElement('canvas');
  cRough.width = w;
  cRough.height = h;
  const rctx = cRough.getContext('2d')!;

  const cBump = document.createElement('canvas');
  cBump.width = w;
  cBump.height = h;
  const bctx = cBump.getContext('2d')!;

  // Sunlit architectural precast concrete / limestone base
  ctx.fillStyle = concreteHex;
  ctx.fillRect(0, 0, w, h);
  rctx.fillStyle = '#cfcfcf';
  rctx.fillRect(0, 0, w, h);
  bctx.fillStyle = '#d4d4d4';
  bctx.fillRect(0, 0, w, h);

  // Subtle vertical weathering streaks & panel grain
  for (let i = 0; i < 65; i++) {
    const sx = rand() * w;
    ctx.fillStyle = rand() > 0.5 ? 'rgba(0,0,0,0.035)' : 'rgba(255,255,255,0.05)';
    ctx.fillRect(sx, 0, 2 + rand() * 8, h);
  }
  for (let i = 0; i < 5000; i++) {
    ctx.fillStyle = rand() > 0.5 ? 'rgba(255,255,255,0.04)' : 'rgba(15,23,42,0.04)';
    ctx.fillRect(rand() * w, rand() * h, 2, 2);
  }

  const cols = 8;
  const rows = 14;
  const cw = w / cols;
  const rh = h / rows;

  for (let r = 0; r < rows; r++) {
    const y = r * rh;
    // Recessed concrete slab edge shadow line
    ctx.fillStyle = 'rgba(15, 23, 42, 0.16)';
    ctx.fillRect(0, y, w, 2);
    bctx.fillStyle = '#909090';
    bctx.fillRect(0, y, w, 2);

    // Mechanical louvered equipment floor every 12th story
    if (r === 6) {
      ctx.fillStyle = '#7e8896';
      ctx.fillRect(0, y + 2, w, rh - 4);
      ctx.fillStyle = '#4f5866';
      for (let ly = y + 6; ly < y + rh - 4; ly += 5) {
        ctx.fillRect(0, ly, w, 2);
      }
      rctx.fillStyle = '#b0b0b0';
      rctx.fillRect(0, y + 2, w, rh - 4);
      continue;
    }

    for (let c = 0; c < cols; c++) {
      const x = c * cw;
      const wx = x + 4;
      const wy = y + 6;
      const ww = cw - 8;
      const wh = rh - 10;

      // Reflective sky-tinted architectural glazing with natural floor-to-floor variation
      const g = ctx.createLinearGradient(wx, wy, wx, wy + wh);
      const tone = rand();
      if (tone > 0.65) {
        g.addColorStop(0, '#7eb0db');
        g.addColorStop(0.45, glassHex);
        g.addColorStop(1, '#264463');
      } else if (tone > 0.3) {
        g.addColorStop(0, '#93c1e8');
        g.addColorStop(0.55, '#467099');
        g.addColorStop(1, '#1f364f');
      } else {
        g.addColorStop(0, '#5a83ad');
        g.addColorStop(0.5, '#345578');
        g.addColorStop(1, '#1a2d42');
      }
      ctx.fillStyle = g;
      ctx.fillRect(wx, wy, ww, wh);

      // Subtle sunlit interior Venetian blinds or bright diagonal sky reflection
      if (rand() > 0.45) {
        ctx.fillStyle = 'rgba(241, 245, 249, 0.24)';
        ctx.fillRect(wx + 1, wy + 1, ww - 2, wh * (0.18 + rand() * 0.32));
      }
      // Subtle specular reflection slant across glass panes
      if (rand() > 0.42) {
        ctx.fillStyle = 'rgba(255, 255, 255, 0.14)';
        ctx.beginPath();
        ctx.moveTo(wx, wy + wh);
        ctx.lineTo(wx + ww * 0.55, wy);
        ctx.lineTo(wx + ww * 0.8, wy);
        ctx.lineTo(wx + ww * 0.25, wy + wh);
        ctx.closePath();
        ctx.fill();
      }

      // Glossy low-roughness glass vs matte concrete mullions
      rctx.fillStyle = '#1f1f1f';
      rctx.fillRect(wx, wy, ww, wh);
      bctx.fillStyle = '#363636';
      bctx.fillRect(wx, wy, ww, wh);

      // Thin anodized aluminum window frame mullion
      ctx.fillStyle = '#b4bdc7';
      ctx.fillRect(wx + ww * 0.5 - 1, wy, 2, wh);
      ctx.strokeStyle = 'rgba(15, 23, 42, 0.28)';
      ctx.lineWidth = 1;
      ctx.strokeRect(wx, wy, ww, wh);
    }
  }

  // Prominent vertical architectural pilasters for crisp daylight relief
  for (let c = 0; c <= cols; c += 2) {
    const px = c * cw - 2;
    ctx.fillStyle = concreteHex;
    ctx.fillRect(px, 0, 5, h);
    ctx.fillStyle = 'rgba(15, 23, 42, 0.18)';
    ctx.fillRect(px + 5, 0, 2, h);
    bctx.fillStyle = '#f8f8f8';
    bctx.fillRect(px, 0, 5, h);
  }

  const map = new THREE.CanvasTexture(cMap);
  map.wrapS = THREE.RepeatWrapping;
  map.wrapT = THREE.RepeatWrapping;
  map.colorSpace = THREE.SRGBColorSpace;
  const roughnessMap = new THREE.CanvasTexture(cRough);
  roughnessMap.wrapS = THREE.RepeatWrapping;
  roughnessMap.wrapT = THREE.RepeatWrapping;
  const bumpMap = new THREE.CanvasTexture(cBump);
  bumpMap.wrapS = THREE.RepeatWrapping;
  bumpMap.wrapT = THREE.RepeatWrapping;
  return { map, roughnessMap, bumpMap };
}

export function createDayStorefrontTexture(accentHex = '#0f766e', seed = 11): THREE.CanvasTexture {
  const w = 512;
  const h = 128;
  const rand = createSeededRand(seed * 2719 + 41);
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d')!;

  // Warm sunlit sandstone/travertine ground-floor colonnade
  ctx.fillStyle = '#c8c3b8';
  ctx.fillRect(0, 0, w, h);

  const shops = 4;
  const sw = w / shops;
  const awningPalette = ['#1e3a5f', '#7c2d12', '#14532d', '#334155', accentHex];
  for (let i = 0; i < shops; i++) {
    const sx = i * sw + 8;
    const width = sw - 16;

    // Signage fascia board
    ctx.fillStyle = '#1e293b';
    ctx.fillRect(sx, 12, width, 20);
    ctx.fillStyle = '#f8fafc';
    ctx.fillRect(sx + 18, 19, width * (0.4 + rand() * 0.25), 6);

    // Striped canvas retail awning
    const ac = awningPalette[(i + seed) % awningPalette.length];
    for (let ax = 0; ax < width; ax += 12) {
      ctx.fillStyle = (ax / 12) % 2 === 0 ? ac : '#f1f5f9';
      ctx.fillRect(sx + ax, 32, Math.min(12, width - ax), 14);
    }

    // Dark recessed interior depth + sky-reflecting plate-glass shop window
    const wg = ctx.createLinearGradient(0, 46, 0, 120);
    wg.addColorStop(0, '#507294');
    wg.addColorStop(0.35, '#2b3e52');
    wg.addColorStop(1, '#1a2029');
    ctx.fillStyle = wg;
    ctx.fillRect(sx, 46, width, 74);

    // Subtle sunlit diagonal reflection sheen on glass
    ctx.fillStyle = 'rgba(255,255,255,0.18)';
    ctx.beginPath();
    ctx.moveTo(sx + 8, 120);
    ctx.lineTo(sx + 38, 46);
    ctx.lineTo(sx + 56, 46);
    ctx.lineTo(sx + 26, 120);
    ctx.closePath();
    ctx.fill();

    // Brushed aluminum mullions & glass door
    ctx.fillStyle = '#cbd5e1';
    ctx.fillRect(sx + width * 0.34, 46, 3, 74);
    ctx.fillRect(sx + width * 0.66, 46, 3, 74);
    ctx.fillStyle = '#1e293b';
    ctx.fillRect(sx, 118, width, 4);
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.ClampToEdgeWrapping;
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



