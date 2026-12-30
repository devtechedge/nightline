import * as THREE from 'three';
import { createSeededRand } from '@/lib/game/textures/cache';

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

