import * as THREE from 'three';
export { createSeededRandom } from '@/lib/game/rng';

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

export type SkyDomeUniforms = {
  [uniform: string]: THREE.IUniform<unknown>;
  uTime: { value: number };
  uTop: { value: THREE.Color };
  uMid: { value: THREE.Color };
  uHorizon: { value: THREE.Color };
  uGlow: { value: THREE.Color };
  uSunColor: { value: THREE.Color };
  uSunDir: { value: THREE.Vector3 };
  uDayMix: { value: number };
  uSunsetFactor: { value: number };
  uNightFactor: { value: number };
  uStormFactor: { value: number };
  uWetness: { value: number };
  uLightning: { value: number };
};

export interface SkyDomeHandle {
  mesh: THREE.Mesh;
  uniforms: SkyDomeUniforms;
  dispose: () => void;
}

export function buildSkyDome(): SkyDomeHandle {
  const geo = new THREE.SphereGeometry(1750, 32, 20);
  const uniforms: SkyDomeUniforms = {
    uTime: { value: 0.0 },
    uTop: { value: new THREE.Color(0x1f72dc) },
    uMid: { value: new THREE.Color(0x6db5f5) },
    uHorizon: { value: new THREE.Color(0xe3f1fc) },
    uGlow: { value: new THREE.Color(0xfff4d6) },
    uSunColor: { value: new THREE.Color(0xfff7dc) },
    uSunDir: { value: new THREE.Vector3(0.45, 0.52, -0.72).normalize() },
    uDayMix: { value: 1.0 },
    uSunsetFactor: { value: 0.0 },
    uNightFactor: { value: 0.0 },
    uStormFactor: { value: 0.0 },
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
      uniform float uTime;
      uniform vec3 uTop;
      uniform vec3 uMid;
      uniform vec3 uHorizon;
      uniform vec3 uGlow;
      uniform vec3 uSunColor;
      uniform vec3 uSunDir;
      uniform float uDayMix;
      uniform float uSunsetFactor;
      uniform float uNightFactor;
      uniform float uStormFactor;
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
          p *= 2.04;
          a *= 0.5;
        }
        return v;
      }

      void main() {
        vec3 dir = normalize(vWorldDir);
        float h = clamp(dir.y, 0.0, 1.0);
        vec3 col = mix(uHorizon, uMid, smoothstep(0.0, 0.28, h));
        col = mix(col, uTop, smoothstep(0.24, 0.82, h));

        // Sun / moon atmospheric scatter & crisp solar disc
        float sunAmt = max(0.0, dot(dir, normalize(uSunDir)));
        col += uGlow * exp(-h * 7.8) * (0.28 + 0.36 * uDayMix + 0.25 * uSunsetFactor);
        col += uSunColor * pow(sunAmt, 12.0) * 0.3 * (0.35 + 0.65 * uDayMix) * (1.0 - uWetness * 0.55);
        col += uSunColor * smoothstep(0.9965, 0.9992, sunAmt) * (0.24 + 0.95 * uDayMix) * (1.0 - uWetness * 0.72);

        // High-altitude stars only on clear nights
        if (uNightFactor > 0.35 && uWetness < 0.5 && h > 0.12) {
          vec2 uv = floor(dir.xz / (h + 0.25) * 190.0);
          float s = hash(uv);
          if (s > 0.9965) {
            float twinkle = 0.78 + 0.22 * sin(uTime * 2.4 + s * 400.0);
            col += vec3(0.76, 0.86, 1.0) * smoothstep(0.12, 0.42, h) * 0.7 * uNightFactor * twinkle;
          }
        }

        // Single unified drifting volumetric-feel cloud layer across all weather moods
        if (h > 0.03) {
          vec2 cuv = dir.xz / (h + 0.19) * 1.42 + vec2(uTime * 0.008, uTime * 0.003);
          float c = fbm(cuv + vec2(1.4, -0.7));
          float density = fbm(cuv * 1.85 - vec2(uTime * 0.004, 0.9));
          float cloudVal = mix(c, density, 0.35);
          float cover = smoothstep(0.49 - uStormFactor * 0.24, 0.81 - uStormFactor * 0.12, cloudVal);
          float horizonFade = smoothstep(0.03, 0.22, h) * smoothstep(1.0, 0.55, h);

          vec3 dayCloud = mix(vec3(0.84, 0.89, 0.96), vec3(1.0, 0.99, 0.96), smoothstep(0.2, 0.85, 0.5 + 0.5 * sunAmt));
          vec3 sunsetCloud = mix(vec3(0.46, 0.26, 0.44), vec3(1.0, 0.74, 0.48), 0.35 + 0.65 * pow(sunAmt, 2.0));
          vec3 nightCloud = mix(vec3(0.04, 0.06, 0.11), vec3(0.13, 0.17, 0.28), smoothstep(0.3, 0.85, cloudVal));

          vec3 cloudCol = mix(nightCloud, sunsetCloud, uSunsetFactor);
          cloudCol = mix(cloudCol, dayCloud, uDayMix);
          cloudCol *= (1.0 - uStormFactor * 0.35);
          cloudCol += vec3(0.68, 0.8, 1.0) * uLightning * 0.9;

          float alpha = cover * horizonFade * (0.42 + uDayMix * 0.34 + uStormFactor * 0.36);
          col = mix(col, cloudCol, clamp(alpha, 0.0, 0.92));
        }

        col += vec3(0.75, 0.85, 1.0) * uLightning * (0.38 + 0.58 * h);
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

/**
 * Lightweight pseudo-interior parallax room shader injected into building
 * facade materials so skyscrapers reveal glowing office floors and vertical
 * blinds from oblique driving angles at night with zero extra geometry.
 */
export function attachParallaxWindowShader(mat: THREE.MeshStandardMaterial): void {
  mat.onBeforeCompile = (shader) => {
    shader.vertexShader = shader.vertexShader
      .replace(
        '#include <common>',
        `#include <common>
         varying vec3 vIntWorldPos;
         varying vec3 vIntWorldNormal;`,
      )
      .replace(
        '#include <worldpos_vertex>',
        `#include <worldpos_vertex>
         vIntWorldPos = (modelMatrix * vec4(transformed, 1.0)).xyz;
         vIntWorldNormal = normalize(mat3(modelMatrix) * objectNormal);`,
      );
    shader.fragmentShader = shader.fragmentShader
      .replace(
        '#include <common>',
        `#include <common>
         varying vec3 vIntWorldPos;
         varying vec3 vIntWorldNormal;
         float nlRoomHash(vec2 p) {
           return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453);
         }`,
      )
      .replace(
        '#include <emissivemap_fragment>',
        `#include <emissivemap_fragment>
         if (abs(vIntWorldNormal.y) < 0.35) {
           vec3 viewDir = normalize(cameraPosition - vIntWorldPos);
           vec2 cellCoord = vec2(vIntWorldPos.x + vIntWorldPos.z, vIntWorldPos.y) * 0.24;
           vec2 cellId = floor(cellCoord);
           vec2 local = fract(cellCoord) - 0.5;
           float lit = step(0.54, nlRoomHash(cellId));
           vec2 shift = local - viewDir.xy * 0.14;
           float depthMask = smoothstep(0.46, 0.12, max(abs(shift.x), abs(shift.y)));
           float warmMix = nlRoomHash(cellId + 7.3);
           vec3 roomGlow = mix(vec3(0.45, 0.78, 1.0), vec3(1.0, 0.82, 0.52), warmMix);
           totalEmissiveRadiance += roomGlow * lit * depthMask * 0.16;
         }`,
      );
  };
}


