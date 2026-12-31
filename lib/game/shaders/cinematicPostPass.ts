import * as THREE from 'three';
import type { PhotoLut } from '@/lib/game/types';

export interface CinematicPostUniforms {
  [uniform: string]: THREE.IUniform<unknown>;
  tDiffuse: THREE.IUniform<THREE.Texture | null>;
  uLutMode: THREE.IUniform<number>;
  uDofBlur: THREE.IUniform<number>;
  uChromaticAberration: THREE.IUniform<number>;
  uVignette: THREE.IUniform<number>;
  uDamageDesat: THREE.IUniform<number>;
  uImpactFlash: THREE.IUniform<number>;
  uGrainAmount: THREE.IUniform<number>;
  uTime: THREE.IUniform<number>;
  uResolution: THREE.IUniform<THREE.Vector2>;
}

export function lutModeToIndex(lut: PhotoLut): number {
  switch (lut) {
    case 'cinema':
      return 1;
    case 'cyber':
      return 2;
    case 'golden':
      return 3;
    case 'mono':
      return 4;
    case 'none':
    default:
      return 0;
  }
}

export interface CinematicPostPassParams {
  lut?: PhotoLut;
  dofBlur?: number;
  chromaticAberration?: number;
  vignette?: number;
  damageDesat?: number;
  impactFlash?: number;
  grainAmount?: number;
  timeSec?: number;
}

export const CinematicPostShader = {
  name: 'NightlineCinematicPostShader',
  uniforms: {
    tDiffuse: { value: null },
    uLutMode: { value: 0 },
    uDofBlur: { value: 0 },
    uChromaticAberration: { value: 0 },
    uVignette: { value: 0.16 },
    uDamageDesat: { value: 0 },
    uImpactFlash: { value: 0 },
    uGrainAmount: { value: 0.015 },
    uTime: { value: 0 },
    uResolution: { value: new THREE.Vector2(1280, 720) },
  } as CinematicPostUniforms,
  vertexShader: /* glsl */ `
    varying vec2 vUv;
    void main() {
      vUv = uv;
      gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
    }
  `,
  fragmentShader: /* glsl */ `
    uniform sampler2D tDiffuse;
    uniform float uLutMode;
    uniform float uDofBlur;
    uniform float uChromaticAberration;
    uniform float uVignette;
    uniform float uDamageDesat;
    uniform float uImpactFlash;
    uniform float uGrainAmount;
    uniform float uTime;
    uniform vec2 uResolution;
    varying vec2 vUv;

    float nlHash(vec2 p) {
      return fract(sin(dot(p, vec2(12.9898, 78.233))) * 43758.5453);
    }

    vec3 nlSampleWithCA(vec2 uv, float caAmount) {
      if (caAmount <= 0.0001) {
        return texture2D(tDiffuse, uv).rgb;
      }
      vec2 center = uv - 0.5;
      float edge = dot(center, center) * 2.2;
      vec2 offset = center * caAmount * edge;
      float r = texture2D(tDiffuse, clamp(uv + offset, 0.0, 1.0)).r;
      float g = texture2D(tDiffuse, clamp(uv, 0.0, 1.0)).g;
      float b = texture2D(tDiffuse, clamp(uv - offset, 0.0, 1.0)).b;
      return vec3(r, g, b);
    }

    vec3 nlApplyLut(vec3 col, float mode) {
      int m = int(mode + 0.5);
      if (m == 1) {
        // Cinema: crisp teal-shadow / warm-highlight film curve
        vec3 lifted = pow(max(col, vec3(0.0)), vec3(0.98, 1.0, 1.04));
        float lum = dot(lifted, vec3(0.299, 0.587, 0.114));
        vec3 shadows = vec3(0.92, 1.02, 1.09);
        vec3 highs = vec3(1.09, 1.02, 0.91);
        vec3 graded = lifted * mix(shadows, highs, smoothstep(0.18, 0.78, lum));
        return mix(vec3(lum), graded, 1.12);
      } else if (m == 2) {
        // Cyber: high-contrast neon cyan/magenta split
        float lum = dot(col, vec3(0.299, 0.587, 0.114));
        vec3 shadowTint = vec3(0.86, 1.04, 1.18);
        vec3 highTint = vec3(1.16, 0.88, 1.12);
        vec3 graded = col * mix(shadowTint, highTint, smoothstep(0.22, 0.72, lum));
        graded = (graded - 0.5) * 1.12 + 0.5;
        return max(graded, vec3(0.0));
      } else if (m == 3) {
        // Golden: warm sunset gold + soft cream highlights
        vec3 warm = col * vec3(1.12, 1.02, 0.84) + vec3(0.025, 0.012, 0.0);
        float lum = dot(warm, vec3(0.299, 0.587, 0.114));
        return mix(vec3(lum), warm, 1.15);
      } else if (m == 4) {
        // Mono: punchy silver-gelatin black & white
        float lum = dot(col, vec3(0.299, 0.587, 0.114));
        lum = smoothstep(0.03, 0.97, lum);
        lum = pow(max(lum, 0.0), 1.08);
        return vec3(lum);
      }
      return col;
    }

    void main() {
      vec3 base = nlSampleWithCA(vUv, uChromaticAberration);

      // Edge-weighted bokeh DoF blur (sharp in the center focal region)
      if (uDofBlur > 0.02) {
        vec2 centered = (vUv - 0.5) * vec2(1.0, 1.15);
        float coc = smoothstep(0.18, 0.62, length(centered)) * uDofBlur;
        if (coc > 0.02) {
          vec2 texel = coc / max(uResolution, vec2(1.0));
          vec3 acc = base * 0.22;
          acc += texture2D(tDiffuse, clamp(vUv + vec2( 1.0,  0.0) * texel * 1.4, 0.0, 1.0)).rgb * 0.11;
          acc += texture2D(tDiffuse, clamp(vUv + vec2(-1.0,  0.0) * texel * 1.4, 0.0, 1.0)).rgb * 0.11;
          acc += texture2D(tDiffuse, clamp(vUv + vec2( 0.0,  1.0) * texel * 1.4, 0.0, 1.0)).rgb * 0.11;
          acc += texture2D(tDiffuse, clamp(vUv + vec2( 0.0, -1.0) * texel * 1.4, 0.0, 1.0)).rgb * 0.11;
          acc += texture2D(tDiffuse, clamp(vUv + vec2( 0.72,  0.72) * texel * 2.2, 0.0, 1.0)).rgb * 0.085;
          acc += texture2D(tDiffuse, clamp(vUv + vec2(-0.72,  0.72) * texel * 2.2, 0.0, 1.0)).rgb * 0.085;
          acc += texture2D(tDiffuse, clamp(vUv + vec2( 0.72, -0.72) * texel * 2.2, 0.0, 1.0)).rgb * 0.085;
          acc += texture2D(tDiffuse, clamp(vUv + vec2(-0.72, -0.72) * texel * 2.2, 0.0, 1.0)).rgb * 0.085;
          base = acc;
        }
      }

      // Color grade LUT
      base = nlApplyLut(base, uLutMode);

      // Damage / busted desaturation with slight crimson pulse
      if (uDamageDesat > 0.005) {
        float lum = dot(base, vec3(0.299, 0.587, 0.114));
        vec3 desaturated = mix(base, vec3(lum), clamp(uDamageDesat * 0.85, 0.0, 0.92));
        float edge = smoothstep(0.22, 0.82, length((vUv - 0.5) * 1.45));
        base = mix(desaturated, desaturated * vec3(1.18, 0.72, 0.72), edge * uDamageDesat * 0.55);
      }

      // Brief impact flash on hard collisions / breaker smashes
      if (uImpactFlash > 0.005) {
        base = mix(base, vec3(1.0, 0.97, 0.92), clamp(uImpactFlash * 0.35, 0.0, 0.45));
      }

      // Subtle cinematic vignette
      if (uVignette > 0.001) {
        float dist = length((vUv - 0.5) * vec2(1.06, 1.18));
        float vig = smoothstep(0.46, 0.98, dist);
        base *= 1.0 - vig * clamp(uVignette, 0.0, 0.65);
      }

      // Fine animated film grain (0 on performance profile)
      if (uGrainAmount > 0.0005) {
        float grain = (nlHash(vUv * uResolution + fract(uTime * 13.7) * 97.0) - 0.5) * uGrainAmount;
        base = max(base + grain, vec3(0.0));
      }

      gl_FragColor = vec4(base, 1.0);
    }
  `,
};
