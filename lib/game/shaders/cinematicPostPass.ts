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
  uMotionBlur: THREE.IUniform<number>;
  uAnamorphic: THREE.IUniform<number>;
  uWetSheen: THREE.IUniform<number>;
  uRainDrops: THREE.IUniform<number>;
  uWiperAngle: THREE.IUniform<number>;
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
  motionBlur?: number;
  anamorphic?: number;
  wetSheen?: number;
  rainDrops?: number;
  wiperAngle?: number;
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
    uMotionBlur: { value: 0 },
    uAnamorphic: { value: 0.22 },
    uWetSheen: { value: 0 },
    uRainDrops: { value: 0 },
    uWiperAngle: { value: 0 },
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
    uniform float uMotionBlur;
    uniform float uAnamorphic;
    uniform float uWetSheen;
    uniform float uRainDrops;
    uniform float uWiperAngle;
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
        vec3 lifted = pow(max(col, vec3(0.0)), vec3(0.98, 1.0, 1.04));
        float lum = dot(lifted, vec3(0.299, 0.587, 0.114));
        vec3 shadows = vec3(0.92, 1.02, 1.09);
        vec3 highs = vec3(1.09, 1.02, 0.91);
        vec3 graded = lifted * mix(shadows, highs, smoothstep(0.18, 0.78, lum));
        return mix(vec3(lum), graded, 1.12);
      } else if (m == 2) {
        float lum = dot(col, vec3(0.299, 0.587, 0.114));
        vec3 shadowTint = vec3(0.86, 1.04, 1.18);
        vec3 highTint = vec3(1.16, 0.88, 1.12);
        vec3 graded = col * mix(shadowTint, highTint, smoothstep(0.22, 0.72, lum));
        graded = (graded - 0.5) * 1.12 + 0.5;
        return max(graded, vec3(0.0));
      } else if (m == 3) {
        vec3 warm = col * vec3(1.12, 1.02, 0.84) + vec3(0.025, 0.012, 0.0);
        float lum = dot(warm, vec3(0.299, 0.587, 0.114));
        return mix(vec3(lum), warm, 1.15);
      } else if (m == 4) {
        float lum = dot(col, vec3(0.299, 0.587, 0.114));
        lum = smoothstep(0.03, 0.97, lum);
        lum = pow(max(lum, 0.0), 1.08);
        return vec3(lum);
      }
      return col;
    }

    // Lightweight GPU raindrop refraction offset with wiper clear mask
    vec2 nlRainUvOffset(vec2 uv, float amount, float wiperAng) {
      if (amount <= 0.02) return vec2(0.0);
      vec2 p = uv - vec2(0.5, 0.02);
      float ang = atan(p.y, p.x);
      float distW = length(p);
      float wiped = smoothstep(0.06, 0.22, abs(ang - (1.57 + sin(wiperAng) * 0.92)));
      float wipeMask = (distW < 0.72) ? mix(0.15, 1.0, wiped) : 1.0;

      vec2 grid = uv * vec2(18.0, 12.0) + vec2(0.0, uTime * 2.4);
      vec2 cell = floor(grid);
      vec2 local = fract(grid) - 0.5;
      float seed = nlHash(cell);
      if (seed < 0.62) return vec2(0.0);
      local.y += sin(uTime * 3.0 + seed * 12.0) * 0.12;
      float d = length(local * vec2(1.0, 1.35));
      float drop = smoothstep(0.22, 0.02, d);
      return local * drop * 0.028 * amount * wipeMask;
    }

    void main() {
      vec2 sampleUv = clamp(vUv + nlRainUvOffset(vUv, uRainDrops, uWiperAngle), 0.0, 1.0);
      vec3 base = nlSampleWithCA(sampleUv, uChromaticAberration);

      // Speed-proportional radial directional motion blur (center stays sharp)
      if (uMotionBlur > 0.015) {
        vec2 dir = sampleUv - 0.5;
        float edgeMask = smoothstep(0.12, 0.65, length(dir));
        vec2 blurStep = dir * uMotionBlur * 0.028 * edgeMask;
        vec3 mb = base * 0.36;
        mb += texture2D(tDiffuse, clamp(sampleUv - blurStep * 1.0, 0.0, 1.0)).rgb * 0.22;
        mb += texture2D(tDiffuse, clamp(sampleUv - blurStep * 2.0, 0.0, 1.0)).rgb * 0.16;
        mb += texture2D(tDiffuse, clamp(sampleUv - blurStep * 3.0, 0.0, 1.0)).rgb * 0.14;
        mb += texture2D(tDiffuse, clamp(sampleUv - blurStep * 4.0, 0.0, 1.0)).rgb * 0.12;
        base = mb;
      }

      // Edge-weighted bokeh DoF blur (Photo Mode / depth-style focus)
      if (uDofBlur > 0.02) {
        vec2 centered = (sampleUv - 0.5) * vec2(1.0, 1.15);
        float coc = smoothstep(0.18, 0.62, length(centered)) * uDofBlur;
        if (coc > 0.02) {
          vec2 texel = coc / max(uResolution, vec2(1.0));
          vec3 acc = base * 0.22;
          acc += texture2D(tDiffuse, clamp(sampleUv + vec2( 1.0,  0.0) * texel * 1.4, 0.0, 1.0)).rgb * 0.11;
          acc += texture2D(tDiffuse, clamp(sampleUv + vec2(-1.0,  0.0) * texel * 1.4, 0.0, 1.0)).rgb * 0.11;
          acc += texture2D(tDiffuse, clamp(sampleUv + vec2( 0.0,  1.0) * texel * 1.4, 0.0, 1.0)).rgb * 0.11;
          acc += texture2D(tDiffuse, clamp(sampleUv + vec2( 0.0, -1.0) * texel * 1.4, 0.0, 1.0)).rgb * 0.11;
          acc += texture2D(tDiffuse, clamp(sampleUv + vec2( 0.72,  0.72) * texel * 2.2, 0.0, 1.0)).rgb * 0.085;
          acc += texture2D(tDiffuse, clamp(sampleUv + vec2(-0.72,  0.72) * texel * 2.2, 0.0, 1.0)).rgb * 0.085;
          acc += texture2D(tDiffuse, clamp(sampleUv + vec2( 0.72, -0.72) * texel * 2.2, 0.0, 1.0)).rgb * 0.085;
          acc += texture2D(tDiffuse, clamp(sampleUv + vec2(-0.72, -0.72) * texel * 2.2, 0.0, 1.0)).rgb * 0.085;
          base = acc;
        }
      }

      // Anamorphic horizontal lens streaks on HDR highlights (headlights, brake lights, streetlamps)
      if (uAnamorphic > 0.01) {
        vec2 hOff = vec2(1.0 / max(uResolution.x, 1.0), 0.0);
        vec3 flare = vec3(0.0);
        float offsets[6];
        offsets[0] = 1.5;
        offsets[1] = 3.0;
        offsets[2] = 5.0;
        offsets[3] = 7.5;
        offsets[4] = 10.5;
        offsets[5] = 14.0;
        float weights[6];
        weights[0] = 0.28;
        weights[1] = 0.22;
        weights[2] = 0.16;
        weights[3] = 0.12;
        weights[4] = 0.08;
        weights[5] = 0.05;
        for (int i = 0; i < 6; i++) {
          vec3 sL = texture2D(tDiffuse, clamp(sampleUv - hOff * offsets[i], 0.0, 1.0)).rgb;
          vec3 sR = texture2D(tDiffuse, clamp(sampleUv + hOff * offsets[i], 0.0, 1.0)).rgb;
          float bL = smoothstep(0.92, 1.65, dot(sL, vec3(0.3, 0.5, 0.2)));
          float bR = smoothstep(0.92, 1.65, dot(sR, vec3(0.3, 0.5, 0.2)));
          flare += (sL * bL + sR * bR) * weights[i];
        }
        base += flare * vec3(0.55, 0.86, 1.15) * (uAnamorphic * 0.68);
      }

      // Lower-screen wet asphalt reflection sheen boost during rain
      if (uWetSheen > 0.02 && sampleUv.y < 0.45) {
        float mirrorY = clamp(0.9 - sampleUv.y, 0.0, 1.0);
        vec3 reflSample = texture2D(tDiffuse, vec2(sampleUv.x, mirrorY)).rgb;
        float reflLum = max(0.0, dot(reflSample, vec3(0.299, 0.587, 0.114)) - 0.35);
        float mask = smoothstep(0.45, 0.06, sampleUv.y) * uWetSheen * 0.18;
        base += reflSample * reflLum * mask;
      }

      base = nlApplyLut(base, uLutMode);

      if (uDamageDesat > 0.005) {
        float lum = dot(base, vec3(0.299, 0.587, 0.114));
        vec3 desaturated = mix(base, vec3(lum), clamp(uDamageDesat * 0.85, 0.0, 0.92));
        float edge = smoothstep(0.22, 0.82, length((sampleUv - 0.5) * 1.45));
        base = mix(desaturated, desaturated * vec3(1.18, 0.72, 0.72), edge * uDamageDesat * 0.55);
      }

      if (uImpactFlash > 0.005) {
        base = mix(base, vec3(1.0, 0.97, 0.92), clamp(uImpactFlash * 0.35, 0.0, 0.45));
      }

      if (uVignette > 0.001) {
        float dist = length((sampleUv - 0.5) * vec2(1.06, 1.18));
        float vig = smoothstep(0.46, 0.98, dist);
        base *= 1.0 - vig * clamp(uVignette, 0.0, 0.65);
      }

      if (uGrainAmount > 0.0005) {
        float grain = (nlHash(sampleUv * uResolution + fract(uTime * 13.7) * 97.0) - 0.5) * uGrainAmount;
        base = max(base + grain, vec3(0.0));
      }

      gl_FragColor = vec4(base, 1.0);
    }
  `,
};
