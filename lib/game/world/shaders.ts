import * as THREE from 'three';

export function createSeededRandom(seed: number): () => number {
  let s = seed >>> 0;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

/**
 * Pure traffic signal cycle phase (16s loop):
 * 0: NS green / EW red (0–6s)
 * 1: NS amber / EW red (6–8s)
 * 2: NS red / EW green (8–14s)
 * 3: NS red / EW amber (14–16s)
 */
export type SignalPhase = 0 | 1 | 2 | 3;

export function getTrafficSignalPhase(elapsedSec: number): SignalPhase {
  const cycle = ((elapsedSec % 16) + 16) % 16;
  if (cycle < 6) return 0;
  if (cycle < 8) return 1;
  if (cycle < 14) return 2;
  return 3;
}

export interface SkyDomeHandle {
  mesh: THREE.Mesh;
  uniforms: {
    uTop: { value: THREE.Color };
    uMid: { value: THREE.Color };
    uHorizon: { value: THREE.Color };
    uGlow: { value: THREE.Color };
    uSunColor: { value: THREE.Color };
    uSunDir: { value: THREE.Vector3 };
    uDayMix: { value: number };
    uNightFactor: { value: number };
    uWetness: { value: number };
    uLightning: { value: number };
  };
  dispose: () => void;
}

export function buildSkyDome(): SkyDomeHandle {
  const geo = new THREE.SphereGeometry(1750, 32, 20);
  const uniforms = {
    uTop: { value: new THREE.Color(0x1f72dc) },
    uMid: { value: new THREE.Color(0x6db5f5) },
    uHorizon: { value: new THREE.Color(0xe3f1fc) },
    uGlow: { value: new THREE.Color(0xfff4d6) },
    uSunColor: { value: new THREE.Color(0xfff7dc) },
    uSunDir: { value: new THREE.Vector3(0.45, 0.52, -0.72).normalize() },
    uDayMix: { value: 1.0 },
    uNightFactor: { value: 0.0 },
    uWetness: { value: 0.0 },
    uLightning: { value: 0.0 },
  };
  const mat = new THREE.ShaderMaterial({
    side: THREE.BackSide,
    depthWrite: false,
    uniforms,
    vertexShader: /* glsl */ `
      varying vec3 vWorldDir;
      void main() {
        vec4 wp = modelMatrix * vec4(position, 1.0);
        vWorldDir = normalize(position);
        gl_Position = projectionMatrix * viewMatrix * wp;
      }
    `,
    fragmentShader: /* glsl */ `
      uniform vec3 uTop;
      uniform vec3 uMid;
      uniform vec3 uHorizon;
      uniform vec3 uGlow;
      uniform vec3 uSunColor;
      uniform vec3 uSunDir;
      uniform float uDayMix;
      uniform float uNightFactor;
      uniform float uWetness;
      uniform float uLightning;
      varying vec3 vWorldDir;

      float hash(vec2 p) {
        return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453123);
      }
      float vnoise(vec2 p) {
        vec2 i = floor(p);
        vec2 f = fract(p);
        f = f * f * (3.0 - 2.0 * f);
        float a = hash(i);
        float b = hash(i + vec2(1.0, 0.0));
        float c = hash(i + vec2(0.0, 1.0));
        float d = hash(i + vec2(1.0, 1.0));
        return mix(mix(a, b, f.x), mix(c, d, f.x), f.y);
      }
      float fbm(vec2 p) {
        float v = 0.0;
        float a = 0.5;
        for (int i = 0; i < 4; i++) {
          v += a * vnoise(p);
          p *= 2.03;
          a *= 0.5;
        }
        return v;
      }

      void main() {
        vec3 dir = normalize(vWorldDir);
        float h = clamp(dir.y, 0.0, 1.0);
        vec3 col = mix(uHorizon, uMid, smoothstep(0.0, 0.28, h));
        col = mix(col, uTop, smoothstep(0.24, 0.82, h));

        // Sun / moon glow + horizon atmospheric scatter
        float sunAmt = max(0.0, dot(dir, normalize(uSunDir)));
        col += uGlow * exp(-h * 8.0) * (0.28 + 0.35 * uDayMix);
        col += uSunColor * pow(sunAmt, 12.0) * 0.28 * (0.35 + 0.65 * uDayMix) * (1.0 - uWetness * 0.55);
        col += uSunColor * smoothstep(0.9965, 0.9992, sunAmt) * (0.2 + 0.95 * uDayMix) * (1.0 - uWetness * 0.7);

        // Soft sunlit cumulus clouds in daytime & sunset
        if (uDayMix > 0.15 && h > 0.05) {
          vec2 cuv = dir.xz / (h + 0.22) * 1.65;
          float n = fbm(cuv + vec2(1.4, -0.7));
          float clouds = smoothstep(0.51, 0.78, n) * smoothstep(0.05, 0.22, h) * smoothstep(0.98, 0.45, h);
          vec3 cloudCol = mix(vec3(0.86, 0.91, 0.96), vec3(1.0, 0.99, 0.97), 0.5 + 0.5 * sunAmt);
          col = mix(col, cloudCol, clouds * 0.76 * uDayMix);
        }

        // High-altitude stars only on clear nights
        if (uNightFactor > 0.5 && uWetness < 0.5 && h > 0.14) {
          vec2 uv = floor(dir.xz / (h + 0.25) * 190.0);
          float s = hash(uv);
          if (s > 0.9965) {
            col += vec3(0.75, 0.85, 1.0) * smoothstep(0.14, 0.42, h) * 0.65 * uNightFactor;
          }
        }
        col += vec3(0.75, 0.85, 1.0) * uLightning * (0.4 + 0.6 * h);
        gl_FragColor = vec4(col, 1.0);
      }
    `,
  });
  const mesh = new THREE.Mesh(geo, mat);
  mesh.frustumCulled = false;
  return {
    mesh,
    uniforms,
    dispose: () => {
      geo.dispose();
      mat.dispose();
    },
  };
}
