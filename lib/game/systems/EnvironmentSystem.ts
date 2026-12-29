import * as THREE from 'three';
import type { WeatherMode } from '@/lib/game/types';

export interface EnvironmentStateTarget {
  bg: THREE.Color;
  fogDensity: number;
  keyColor: THREE.Color;
  keyIntensity: number;
  hemiSky: THREE.Color;
  hemiGround: THREE.Color;
  hemiIntensity: number;
  rimColor: THREE.Color;
  rimIntensity: number;
  exposure: number;
  bloomStrength: number;
  envIntensity: number;
  wetness: number;
}

const WEATHER_PRESETS: Record<WeatherMode, () => EnvironmentStateTarget> = {
  day: () => ({
    bg: new THREE.Color(0xb4d5f2),
    fogDensity: 0.00054,
    keyColor: new THREE.Color(0xfff6e3),
    keyIntensity: 2.75,
    hemiSky: new THREE.Color(0xcfeaff),
    hemiGround: new THREE.Color(0x646e78),
    hemiIntensity: 1.22,
    rimColor: new THREE.Color(0x93c5fd),
    rimIntensity: 0.42,
    exposure: 1.04,
    bloomStrength: 0.04,
    envIntensity: 0.94,
    wetness: 0.0,
  }),
  sunset: () => ({
    bg: new THREE.Color(0xd98a6c),
    fogDensity: 0.0012,
    keyColor: new THREE.Color(0xffbd6b),
    keyIntensity: 2.48,
    hemiSky: new THREE.Color(0xfbbf72),
    hemiGround: new THREE.Color(0x3b2c44),
    hemiIntensity: 0.98,
    rimColor: new THREE.Color(0x818cf8),
    rimIntensity: 0.45,
    exposure: 1.08,
    bloomStrength: 0.14,
    envIntensity: 0.86,
    wetness: 0.12,
  }),
  'clear-night': () => ({
    bg: new THREE.Color(0x070a10),
    fogDensity: 0.00215,
    keyColor: new THREE.Color(0xffe8c2),
    keyIntensity: 1.32,
    hemiSky: new THREE.Color(0x64748b),
    hemiGround: new THREE.Color(0x080a0e),
    hemiIntensity: 0.56,
    rimColor: new THREE.Color(0x38bdf8),
    rimIntensity: 0.36,
    exposure: 1.15,
    bloomStrength: 0.34,
    envIntensity: 0.74,
    wetness: 0.18,
  }),
  'light-rain': () => ({
    bg: new THREE.Color(0x080b12),
    fogDensity: 0.003,
    keyColor: new THREE.Color(0xdbeafe),
    keyIntensity: 1.12,
    hemiSky: new THREE.Color(0x64748b),
    hemiGround: new THREE.Color(0x080a0e),
    hemiIntensity: 0.58,
    rimColor: new THREE.Color(0x22d3ee),
    rimIntensity: 0.38,
    exposure: 1.14,
    bloomStrength: 0.36,
    envIntensity: 0.68,
    wetness: 0.72,
  }),
  'heavy-rain': () => ({
    bg: new THREE.Color(0x05070c),
    fogDensity: 0.004,
    keyColor: new THREE.Color(0xbfdbfe),
    keyIntensity: 0.92,
    hemiSky: new THREE.Color(0x475569),
    hemiGround: new THREE.Color(0x05070b),
    hemiIntensity: 0.5,
    rimColor: new THREE.Color(0x38bdf8),
    rimIntensity: 0.35,
    exposure: 1.12,
    bloomStrength: 0.4,
    envIntensity: 0.62,
    wetness: 1.0,
  }),
};

/**
 * Manages PMREM sky reflection cubemaps, continuous weather/time-of-day
 * lighting transitions, dynamic sky cloud dome, shadow frustum tracking,
 * and puddle wetness uniforms.
 */
export class EnvironmentSystem {
  public readonly keyLight: THREE.DirectionalLight;
  public readonly hemiLight: THREE.HemisphereLight;
  public readonly rimLight: THREE.DirectionalLight;
  public readonly cloudDome: THREE.Mesh;
  public readonly cloudUniforms: {
    uTime: { value: number };
    uDayFactor: { value: number };
    uSunsetFactor: { value: number };
    uStormFactor: { value: number };
  };

  public dayEnvTex: THREE.WebGLRenderTarget | null = null;
  public sunsetEnvTex: THREE.WebGLRenderTarget | null = null;
  public nightEnvTex: THREE.WebGLRenderTarget | null = null;

  public currentWeather: WeatherMode = 'day';
  public currentWetness = 0;

  private readonly scene: THREE.Scene;
  private readonly renderer: THREE.WebGLRenderer;
  private readonly currentState: EnvironmentStateTarget;
  private targetState: EnvironmentStateTarget;
  private readonly fog: THREE.FogExp2;
  private readonly bgColor: THREE.Color;
  private inGarage = false;

  constructor(scene: THREE.Scene, renderer: THREE.WebGLRenderer, initialWeather: WeatherMode, shadowsEnabled: boolean) {
    this.scene = scene;
    this.renderer = renderer;
    this.currentWeather = initialWeather;
    this.currentState = WEATHER_PRESETS[initialWeather]();
    this.targetState = WEATHER_PRESETS[initialWeather]();
    this.bgColor = this.currentState.bg.clone();
    this.fog = new THREE.FogExp2(this.bgColor.getHex(), this.currentState.fogDensity);
    this.scene.background = this.bgColor;
    this.scene.fog = this.fog;

    this.bakeEnvMaps();

    // Dynamic procedural cloud dome enclosing the horizon
    this.cloudUniforms = {
      uTime: { value: 0 },
      uDayFactor: { value: initialWeather === 'day' ? 1 : 0 },
      uSunsetFactor: { value: initialWeather === 'sunset' ? 1 : 0 },
      uStormFactor: { value: initialWeather === 'heavy-rain' ? 1 : initialWeather === 'light-rain' ? 0.5 : 0 },
    };
    const cloudMat = new THREE.ShaderMaterial({
      side: THREE.BackSide,
      depthWrite: false,
      transparent: true,
      uniforms: this.cloudUniforms,
      vertexShader: `
        varying vec3 vDir;
        void main() {
          vDir = normalize(position);
          gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
        }
      `,
      fragmentShader: `
        uniform float uTime;
        uniform float uDayFactor;
        uniform float uSunsetFactor;
        uniform float uStormFactor;
        varying vec3 vDir;

        float hash(vec2 p) {
          return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453);
        }
        float noise(vec2 p) {
          vec2 i = floor(p);
          vec2 f = fract(p);
          f = f * f * (3.0 - 2.0 * f);
          return mix(
            mix(hash(i), hash(i + vec2(1.0, 0.0)), f.x),
            mix(hash(i + vec2(0.0, 1.0)), hash(i + vec2(1.0, 1.0)), f.x),
            f.y
          );
        }
        float fbm(vec2 p) {
          float v = 0.0;
          float a = 0.5;
          for (int i = 0; i < 4; i++) {
            v += a * noise(p);
            p *= 2.04;
            a *= 0.5;
          }
          return v;
        }
        void main() {
          if (vDir.y < 0.02) discard;
          vec2 uv = vDir.xz / (vDir.y + 0.18) * 1.35 + vec2(uTime * 0.008, uTime * 0.003);
          float c = fbm(uv);
          float cover = smoothstep(0.46 - uStormFactor * 0.24, 0.80 - uStormFactor * 0.12, c);
          float horizonFade = smoothstep(0.02, 0.22, vDir.y);

          vec3 dayCol = mix(vec3(0.95, 0.97, 1.0), vec3(0.76, 0.84, 0.93), c);
          vec3 sunsetCol = mix(vec3(1.0, 0.72, 0.48), vec3(0.45, 0.28, 0.42), c);
          vec3 nightCol = mix(vec3(0.11, 0.15, 0.24), vec3(0.05, 0.07, 0.12), c);
          vec3 col = mix(nightCol, sunsetCol, uSunsetFactor);
          col = mix(col, dayCol, uDayFactor);

          float alpha = cover * horizonFade * (0.48 + uStormFactor * 0.34);
          gl_FragColor = vec4(col, alpha);
        }
      `,
    });
    this.cloudDome = new THREE.Mesh(new THREE.SphereGeometry(1480, 28, 16), cloudMat);
    this.cloudDome.frustumCulled = false;
    this.scene.add(this.cloudDome);

    // 3-point sunlight / sky / rim rig
    this.hemiLight = new THREE.HemisphereLight(
      this.currentState.hemiSky.getHex(),
      this.currentState.hemiGround.getHex(),
      this.currentState.hemiIntensity,
    );
    this.scene.add(this.hemiLight);

    this.keyLight = new THREE.DirectionalLight(
      this.currentState.keyColor.getHex(),
      this.currentState.keyIntensity,
    );
    this.keyLight.position.set(140, 165, 105);
    if (shadowsEnabled) {
      this.keyLight.castShadow = true;
      this.keyLight.shadow.mapSize.set(1024, 1024);
      const d = 78;
      this.keyLight.shadow.camera.left = -d;
      this.keyLight.shadow.camera.right = d;
      this.keyLight.shadow.camera.top = d;
      this.keyLight.shadow.camera.bottom = -d;
      this.keyLight.shadow.bias = -0.0005;
      this.keyLight.shadow.normalBias = 0.025;
    }
    this.scene.add(this.keyLight);

    this.rimLight = new THREE.DirectionalLight(
      this.currentState.rimColor.getHex(),
      this.currentState.rimIntensity,
    );
    this.rimLight.position.set(-140, 120, -160);
    this.scene.add(this.rimLight);

    this.applyImmediateEnv(initialWeather);
  }

  private bakeEnvMaps(): void {
    const pmrem = new THREE.PMREMGenerator(this.renderer);
    pmrem.compileEquirectangularShader();

    // Sunny Daylight cubemap
    const dayEnv = new THREE.Scene();
    dayEnv.background = new THREE.Color(0x88c0f0);
    dayEnv.add(
      new THREE.Mesh(
        new THREE.SphereGeometry(24, 24, 16),
        new THREE.ShaderMaterial({
          side: THREE.BackSide,
          vertexShader: `varying vec3 vD; void main() { vD = normalize(position); gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
          fragmentShader: `
            varying vec3 vD;
            void main() {
              vec3 d = normalize(vD);
              vec3 col;
              if (d.y >= 0.0) {
                vec3 horizon = vec3(0.89, 0.94, 0.98);
                vec3 mid = vec3(0.45, 0.72, 0.96);
                vec3 top = vec3(0.16, 0.44, 0.84);
                col = mix(horizon, mid, smoothstep(0.0, 0.25, d.y));
                col = mix(col, top, smoothstep(0.22, 0.85, d.y));
                float sun = max(0.0, dot(d, normalize(vec3(0.46, 0.56, -0.68))));
                col += vec3(1.0, 0.97, 0.88) * (pow(sun, 16.0) * 0.45 + smoothstep(0.992, 0.998, sun) * 1.4);
              } else {
                col = mix(vec3(0.62, 0.66, 0.71), vec3(0.32, 0.35, 0.4), clamp(-d.y * 1.8, 0.0, 1.0));
              }
              gl_FragColor = vec4(col, 1.0);
            }
          `,
        }),
      ),
    );
    for (let i = 0; i < 6; i++) {
      const a = (i / 6) * Math.PI * 2;
      const bPanel = new THREE.Mesh(
        new THREE.PlaneGeometry(8, 3.6),
        new THREE.MeshBasicMaterial({ color: i % 2 === 0 ? 0xc8d8e8 : 0xdfe6ee, side: THREE.DoubleSide }),
      );
      bPanel.position.set(Math.sin(a) * 16, 1.8, Math.cos(a) * 16);
      bPanel.lookAt(0, 1.8, 0);
      dayEnv.add(bPanel);
    }
    this.dayEnvTex = pmrem.fromScene(dayEnv, 0.02);

    // Golden Sunset cubemap
    const sunsetEnv = new THREE.Scene();
    sunsetEnv.background = new THREE.Color(0xc97b63);
    sunsetEnv.add(
      new THREE.Mesh(
        new THREE.SphereGeometry(24, 24, 16),
        new THREE.ShaderMaterial({
          side: THREE.BackSide,
          vertexShader: `varying vec3 vD; void main() { vD = normalize(position); gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
          fragmentShader: `
            varying vec3 vD;
            void main() {
              vec3 d = normalize(vD);
              vec3 col;
              if (d.y >= 0.0) {
                col = mix(vec3(0.98, 0.68, 0.42), vec3(0.62, 0.32, 0.46), smoothstep(0.0, 0.32, d.y));
                col = mix(col, vec3(0.16, 0.19, 0.42), smoothstep(0.28, 0.85, d.y));
                float sun = max(0.0, dot(d, normalize(vec3(-0.55, 0.16, -0.82))));
                col += vec3(1.0, 0.8, 0.5) * (pow(sun, 12.0) * 0.6 + smoothstep(0.99, 0.998, sun) * 1.3);
              } else {
                col = mix(vec3(0.32, 0.25, 0.3), vec3(0.14, 0.13, 0.18), clamp(-d.y * 1.8, 0.0, 1.0));
              }
              gl_FragColor = vec4(col, 1.0);
            }
          `,
        }),
      ),
    );
    this.sunsetEnvTex = pmrem.fromScene(sunsetEnv, 0.03);

    // Midnight / Showroom cubemap
    const nightEnv = new THREE.Scene();
    nightEnv.background = new THREE.Color(0x090b10);
    const stripGeo = new THREE.PlaneGeometry(18, 2.0);
    for (const z of [-12, -4, 4, 12]) {
      const m = new THREE.Mesh(
        stripGeo,
        new THREE.MeshBasicMaterial({ color: z < 0 ? 0xe2e8f0 : 0xfde68a, side: THREE.DoubleSide }),
      );
      m.position.set(0, 10, z);
      m.rotation.x = Math.PI / 2;
      nightEnv.add(m);
    }
    const sideLeft = new THREE.Mesh(
      new THREE.PlaneGeometry(24, 2.2),
      new THREE.MeshBasicMaterial({ color: 0x134e4a, side: THREE.DoubleSide }),
    );
    sideLeft.position.set(-14, 2.0, 0);
    sideLeft.rotation.y = Math.PI / 2;
    nightEnv.add(sideLeft);
    const sideRight = new THREE.Mesh(
      new THREE.PlaneGeometry(24, 2.2),
      new THREE.MeshBasicMaterial({ color: 0x4c1d45, side: THREE.DoubleSide }),
    );
    sideRight.position.set(14, 2.0, 0);
    sideRight.rotation.y = -Math.PI / 2;
    nightEnv.add(sideRight);
    nightEnv.add(
      new THREE.Mesh(
        new THREE.CylinderGeometry(18, 18, 4, 24, 1, true),
        new THREE.MeshBasicMaterial({ color: 0x1a2230, side: THREE.BackSide }),
      ),
    );
    this.nightEnvTex = pmrem.fromScene(nightEnv, 0.04);

    pmrem.dispose();
  }

  public setGarageMode(inGarage: boolean, bloomPass: { strength: number }): void {
    this.inGarage = inGarage;
    this.cloudDome.visible = !inGarage;
    if (inGarage) {
      this.scene.background = new THREE.Color(0x131a29);
      this.scene.fog = new THREE.FogExp2(0x131a29, 0.011);
      if (this.nightEnvTex) this.scene.environment = this.nightEnvTex.texture;
      this.scene.environmentIntensity = 1.15;
      this.keyLight.intensity = 2.0;
      this.hemiLight.intensity = 0.95;
      bloomPass.strength = 0.2;
    } else {
      this.scene.background = this.bgColor;
      this.scene.fog = this.fog;
      this.applyImmediateEnv(this.currentWeather);
      bloomPass.strength = this.currentState.bloomStrength;
    }
  }

  public setWeather(weather: WeatherMode, immediate = false): void {
    this.currentWeather = weather;
    this.targetState = WEATHER_PRESETS[weather]();
    if (immediate) {
      const t = this.targetState;
      this.currentState.bg.copy(t.bg);
      this.currentState.fogDensity = t.fogDensity;
      this.currentState.keyColor.copy(t.keyColor);
      this.currentState.keyIntensity = t.keyIntensity;
      this.currentState.hemiSky.copy(t.hemiSky);
      this.currentState.hemiGround.copy(t.hemiGround);
      this.currentState.hemiIntensity = t.hemiIntensity;
      this.currentState.rimColor.copy(t.rimColor);
      this.currentState.rimIntensity = t.rimIntensity;
      this.currentState.exposure = t.exposure;
      this.currentState.bloomStrength = t.bloomStrength;
      this.currentState.envIntensity = t.envIntensity;
      this.currentState.wetness = t.wetness;
    }
    if (!this.inGarage) {
      this.applyImmediateEnv(weather);
    }
  }

  private applyImmediateEnv(weather: WeatherMode): void {
    const targetEnv =
      weather === 'day' ? this.dayEnvTex : weather === 'sunset' ? this.sunsetEnvTex : this.nightEnvTex;
    if (targetEnv) this.scene.environment = targetEnv.texture;
  }

  public update(dt: number, elapsedSec: number, focusX: number, focusZ: number, bloomPass: { strength: number }): void {
    this.cloudUniforms.uTime.value = elapsedSec;
    this.cloudDome.position.set(focusX, 0, focusZ);

    if (this.inGarage) return;

    const k = 1 - Math.exp(-3.2 * dt);
    const c = this.currentState;
    const t = this.targetState;

    c.bg.lerp(t.bg, k);
    c.keyColor.lerp(t.keyColor, k);
    c.hemiSky.lerp(t.hemiSky, k);
    c.hemiGround.lerp(t.hemiGround, k);
    c.rimColor.lerp(t.rimColor, k);
    c.fogDensity = THREE.MathUtils.lerp(c.fogDensity, t.fogDensity, k);
    c.keyIntensity = THREE.MathUtils.lerp(c.keyIntensity, t.keyIntensity, k);
    c.hemiIntensity = THREE.MathUtils.lerp(c.hemiIntensity, t.hemiIntensity, k);
    c.rimIntensity = THREE.MathUtils.lerp(c.rimIntensity, t.rimIntensity, k);
    c.exposure = THREE.MathUtils.lerp(c.exposure, t.exposure, k);
    c.bloomStrength = THREE.MathUtils.lerp(c.bloomStrength, t.bloomStrength, k);
    c.envIntensity = THREE.MathUtils.lerp(c.envIntensity, t.envIntensity, k);
    c.wetness = THREE.MathUtils.lerp(c.wetness, t.wetness, k);
    this.currentWetness = c.wetness;

    this.bgColor.copy(c.bg);
    this.fog.color.copy(c.bg);
    this.fog.density = c.fogDensity;
    this.keyLight.color.copy(c.keyColor);
    this.keyLight.intensity = c.keyIntensity;
    this.hemiLight.color.copy(c.hemiSky);
    this.hemiLight.groundColor.copy(c.hemiGround);
    this.hemiLight.intensity = c.hemiIntensity;
    this.rimLight.color.copy(c.rimColor);
    this.rimLight.intensity = c.rimIntensity;
    this.renderer.toneMappingExposure = c.exposure;
    this.scene.environmentIntensity = c.envIntensity;
    bloomPass.strength = c.bloomStrength;

    const targetDay = this.currentWeather === 'day' ? 1 : 0;
    const targetSunset = this.currentWeather === 'sunset' ? 1 : 0;
    const targetStorm = this.currentWeather === 'heavy-rain' ? 1 : this.currentWeather === 'light-rain' ? 0.5 : 0;
    this.cloudUniforms.uDayFactor.value = THREE.MathUtils.lerp(this.cloudUniforms.uDayFactor.value, targetDay, k);
    this.cloudUniforms.uSunsetFactor.value = THREE.MathUtils.lerp(this.cloudUniforms.uSunsetFactor.value, targetSunset, k);
    this.cloudUniforms.uStormFactor.value = THREE.MathUtils.lerp(this.cloudUniforms.uStormFactor.value, targetStorm, k);

    // Follow player with directional key light so shadows remain crisp everywhere
    this.keyLight.position.set(focusX + 100, 160, focusZ + 80);
    this.keyLight.target.position.set(focusX, 0, focusZ);
    this.keyLight.target.updateMatrixWorld();
  }

  public dispose(): void {
    this.dayEnvTex?.dispose();
    this.sunsetEnvTex?.dispose();
    this.nightEnvTex?.dispose();
    this.cloudDome.geometry.dispose();
    (this.cloudDome.material as THREE.Material).dispose();
  }
}
