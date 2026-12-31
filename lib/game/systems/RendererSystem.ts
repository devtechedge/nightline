import * as THREE from 'three';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { ShaderPass } from 'three/addons/postprocessing/ShaderPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
import {
  CinematicPostShader,
  lutModeToIndex,
  type CinematicPostPassParams,
} from '@/lib/game/shaders/cinematicPostPass';
import type { QualityProfile } from '@/lib/game/types';

export interface RendererSystemOptions {
  container: HTMLElement;
  quality: QualityProfile;
  onWebglError: (message: string) => void;
  onContextLost?: () => void;
  onContextRestored?: () => void;
}

/**
 * Manages WebGL2 renderer, EffectComposer HDR bloom + cinematic post-FX pipeline,
 * software GL detection, quality profiles, and adaptive resolution scaling when
 * frame times exceed 16.6ms.
 */
export class RendererSystem {
  public readonly renderer: THREE.WebGLRenderer;
  public readonly composer: EffectComposer;
  public readonly bloomPass: UnrealBloomPass;
  public readonly cinematicPass: ShaderPass;
  public readonly isSoftwareGl: boolean;
  public quality: QualityProfile;

  public contextLost = false;
  private width: number;
  private height: number;
  private adaptiveScale = 1.0;
  private slowFrameAccum = 0;
  private fastFrameAccum = 0;
  private lastScaleApplyMs = 0;

  constructor(options: RendererSystemOptions) {
    this.isSoftwareGl = RendererSystem.detectSoftwareGl();
    this.quality = options.quality;
    this.width = Math.max(1, options.container.clientWidth || window.innerWidth);
    this.height = Math.max(1, options.container.clientHeight || window.innerHeight);

    this.renderer = new THREE.WebGLRenderer({
      antialias: !this.isSoftwareGl && options.quality !== 'performance',
      powerPreference: 'high-performance',
      preserveDrawingBuffer: true, // enables clean Photo Mode PNG export
    });

    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.08;
    this.renderer.shadowMap.enabled = !this.isSoftwareGl && options.quality !== 'performance';
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    this.applyPixelRatio();
    this.renderer.setSize(this.width, this.height);

    options.container.innerHTML = '';
    options.container.appendChild(this.renderer.domElement);

    this.renderer.domElement.addEventListener('webglcontextlost', (e) => {
      e.preventDefault();
      this.contextLost = true;
      if (options.onContextLost) options.onContextLost();
      else options.onWebglError('WebGL graphics context lost. Reloading usually restores rendering.');
    });

    this.renderer.domElement.addEventListener('webglcontextrestored', () => {
      this.contextLost = false;
      this.applyPixelRatio();
      this.composer.setSize(this.width, this.height);
      options.onContextRestored?.();
    });

    // Placeholders initialized by initComposer once scene & camera exist
    this.bloomPass = new UnrealBloomPass(
      new THREE.Vector2(
        Math.max(1, Math.floor(this.width / (this.isSoftwareGl ? 2 : 1))),
        Math.max(1, Math.floor(this.height / (this.isSoftwareGl ? 2 : 1))),
      ),
      0.04,
      0.36,
      1.05,
    );
    this.cinematicPass = new ShaderPass(CinematicPostShader);
    const res = this.cinematicPass.uniforms.uResolution?.value as THREE.Vector2 | undefined;
    res?.set(this.width, this.height);
    this.composer = new EffectComposer(this.renderer);
  }

  public initComposer(scene: THREE.Scene, camera: THREE.PerspectiveCamera): void {
    this.composer.addPass(new RenderPass(scene, camera));
    this.composer.addPass(this.bloomPass);
    this.composer.addPass(this.cinematicPass);
    this.composer.addPass(new OutputPass());
    this.composer.setSize(this.width, this.height);
  }

  public setPostFX(params: CinematicPostPassParams): void {
    const u = this.cinematicPass.uniforms;
    if (params.lut !== undefined) u.uLutMode.value = lutModeToIndex(params.lut);
    if (params.dofBlur !== undefined) u.uDofBlur.value = Math.max(0, Math.min(8, params.dofBlur));
    if (params.chromaticAberration !== undefined) {
      u.uChromaticAberration.value = Math.max(0, Math.min(0.02, params.chromaticAberration));
    }
    if (params.vignette !== undefined) u.uVignette.value = Math.max(0, Math.min(0.65, params.vignette));
    if (params.damageDesat !== undefined) u.uDamageDesat.value = Math.max(0, Math.min(1, params.damageDesat));
    if (params.impactFlash !== undefined) u.uImpactFlash.value = Math.max(0, Math.min(1, params.impactFlash));
    if (params.timeSec !== undefined) u.uTime.value = params.timeSec;
    if (params.motionBlur !== undefined) {
      u.uMotionBlur.value = this.quality === 'performance' ? 0 : Math.max(0, Math.min(1, params.motionBlur));
    }
    if (params.anamorphic !== undefined) {
      u.uAnamorphic.value = this.quality === 'performance' ? 0 : Math.max(0, Math.min(0.8, params.anamorphic));
    }
    if (params.wetSheen !== undefined) {
      u.uWetSheen.value = this.quality === 'performance' ? 0 : Math.max(0, Math.min(1, params.wetSheen));
    }
    if (params.rainDrops !== undefined) u.uRainDrops.value = Math.max(0, Math.min(1, params.rainDrops));
    if (params.wiperAngle !== undefined) u.uWiperAngle.value = params.wiperAngle;
    if (params.grainAmount !== undefined) {
      u.uGrainAmount.value = this.quality === 'performance' ? 0 : Math.max(0, Math.min(0.06, params.grainAmount));
    } else if (this.quality === 'performance') {
      u.uGrainAmount.value = 0;
    }
  }

  public static detectSoftwareGl(): boolean {
    try {
      const probe = document.createElement('canvas');
      const gl = probe.getContext('webgl2') || probe.getContext('webgl');
      if (!gl) return true;
      const ext = gl.getExtension('WEBGL_debug_renderer_info');
      const gpu = String(gl.getParameter(ext ? ext.UNMASKED_RENDERER_WEBGL : gl.RENDERER));
      gl.getExtension('WEBGL_lose_context')?.loseContext();
      return /SwiftShader|llvmpipe|softpipe|Software|Basic Render/i.test(gpu);
    } catch {
      return true;
    }
  }

  public getMaxPixelRatio(): number {
    if (this.isSoftwareGl) return 1;
    const base = this.quality === 'high' ? 2 : this.quality === 'balanced' ? 1.5 : 1.0;
    return Math.min(window.devicePixelRatio || 1, base);
  }

  private applyPixelRatio(): void {
    const ratio = Math.max(0.7, this.getMaxPixelRatio() * this.adaptiveScale);
    this.renderer.setPixelRatio(ratio);
  }

  public setQuality(quality: QualityProfile): void {
    if (this.quality === quality) return;
    this.quality = quality;
    this.adaptiveScale = 1.0;
    this.renderer.shadowMap.enabled = !this.isSoftwareGl && quality !== 'performance';
    this.applyPixelRatio();
    this.composer.setSize(this.width, this.height);
  }

  /** Soft adaptive resolution scaling when real-GPU frame times exceed 16.6ms. */
  public updateAdaptiveScale(rawDtMs: number, nowMs: number): void {
    if (this.isSoftwareGl || nowMs - this.lastScaleApplyMs < 1500) return;
    if (rawDtMs > 22.5) {
      this.slowFrameAccum += 1;
      this.fastFrameAccum = 0;
      if (this.slowFrameAccum >= 18 && this.adaptiveScale > 0.72) {
        this.adaptiveScale = Math.max(0.72, Number((this.adaptiveScale - 0.1).toFixed(2)));
        this.applyPixelRatio();
        this.lastScaleApplyMs = nowMs;
        this.slowFrameAccum = 0;
      }
    } else if (rawDtMs < 15.2) {
      this.fastFrameAccum += 1;
      this.slowFrameAccum = 0;
      if (this.fastFrameAccum >= 45 && this.adaptiveScale < 1.0) {
        this.adaptiveScale = Math.min(1.0, Number((this.adaptiveScale + 0.08).toFixed(2)));
        this.applyPixelRatio();
        this.lastScaleApplyMs = nowMs;
        this.fastFrameAccum = 0;
      }
    } else {
      this.slowFrameAccum = Math.max(0, this.slowFrameAccum - 1);
    }
  }

  public resize(width: number, height: number): void {
    this.width = Math.max(1, width);
    this.height = Math.max(1, height);
    this.renderer.setSize(this.width, this.height);
    this.composer.setSize(this.width, this.height);
    this.bloomPass.setSize(
      Math.max(1, Math.floor(this.width / (this.isSoftwareGl ? 2 : 1))),
      Math.max(1, Math.floor(this.height / (this.isSoftwareGl ? 2 : 1))),
    );
    const res = this.cinematicPass.uniforms.uResolution?.value as THREE.Vector2 | undefined;
    res?.set(this.width, this.height);
  }

  public render(): void {
    if (this.contextLost) return;
    this.composer.render();
  }

  public captureDataUrl(): string {
    try {
      this.composer.render();
      return this.renderer.domElement.toDataURL('image/png');
    } catch {
      return '';
    }
  }

  public dispose(): void {
    this.composer.dispose();
    this.renderer.dispose();
  }
}
