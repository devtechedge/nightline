import * as THREE from 'three';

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

