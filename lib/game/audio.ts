import { GameSettings, VehicleSpec } from '@/lib/game/types';

export class AudioEngine {
  private ctx: AudioContext | null = null;
  private masterGain: GainNode | null = null;
  private engineGain: GainNode | null = null;
  private effectsGain: GainNode | null = null;
  private musicGain: GainNode | null = null;
  private osc1: OscillatorNode | null = null;
  private osc2: OscillatorNode | null = null;
  private turboOsc: OscillatorNode | null = null;
  private turboGain: GainNode | null = null;
  private tireNoiseGain: GainNode | null = null;
  private tireFilter: BiquadFilterNode | null = null;
  private rainNoiseGain: GainNode | null = null;
  private sirenOsc: OscillatorNode | null = null;
  private sirenGain: GainNode | null = null;
  private musicInterval: number | null = null;
  private unlocked = false;
  private beatStep = 0;

  private settings: GameSettings = {
    masterVolume: 0.7,
    engineVolume: 0.65,
    effectsVolume: 0.75,
    musicVolume: 0.35,
    muted: false,
    quality: 'balanced',
    weather: 'clear-night',
    difficulty: 'street',
    manualTransmission: false,
    speedUnit: 'kmh',
    showMinimap: true,
    showDevDiagnostics: false,
    mobileControlsMode: 'auto',
    cameraShakeScale: 1,
    keyBindings: {
      throttle: 'KeyW',
      brake: 'KeyS',
      left: 'KeyA',
      right: 'KeyD',
      handbrake: 'Space',
      nitrous: 'ShiftLeft',
      camera: 'KeyC',
      reset: 'KeyR',
    },
  };

  public unlock(): void {
    if (this.unlocked || typeof window === 'undefined') return;
    try {
      const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      if (!AudioCtx) return;
      this.ctx = new AudioCtx();
      this.masterGain = this.ctx.createGain();
      this.engineGain = this.ctx.createGain();
      this.effectsGain = this.ctx.createGain();
      this.musicGain = this.ctx.createGain();

      this.engineGain.connect(this.masterGain);
      this.effectsGain.connect(this.masterGain);
      this.musicGain.connect(this.masterGain);
      this.masterGain.connect(this.ctx.destination);

      // Engine harmonic synth pair
      this.osc1 = this.ctx.createOscillator();
      this.osc2 = this.ctx.createOscillator();
      this.osc1.type = 'sawtooth';
      this.osc2.type = 'triangle';

      const engFilter = this.ctx.createBiquadFilter();
      engFilter.type = 'lowpass';
      engFilter.frequency.value = 650;

      const oscSubGain = this.ctx.createGain();
      oscSubGain.gain.value = 0.14;
      this.osc1.connect(engFilter);
      this.osc2.connect(engFilter);
      engFilter.connect(oscSubGain);
      oscSubGain.connect(this.engineGain);
      this.osc1.start();
      this.osc2.start();

      // Turbo whine
      this.turboOsc = this.ctx.createOscillator();
      this.turboOsc.type = 'sine';
      this.turboGain = this.ctx.createGain();
      this.turboGain.gain.value = 0;
      this.turboOsc.connect(this.turboGain);
      this.turboGain.connect(this.engineGain);
      this.turboOsc.start();

      // White noise buffer for tire squeal & rain
      const sampleRate = this.ctx.sampleRate;
      const buf = this.ctx.createBuffer(1, sampleRate * 2, sampleRate);
      const data = buf.getChannelData(0);
      for (let i = 0; i < data.length; i++) data[i] = Math.random() * 2 - 1;

      const tireSrc = this.ctx.createBufferSource();
      tireSrc.buffer = buf;
      tireSrc.loop = true;
      this.tireFilter = this.ctx.createBiquadFilter();
      this.tireFilter.type = 'bandpass';
      this.tireFilter.frequency.value = 1450;
      this.tireFilter.Q.value = 4;
      this.tireNoiseGain = this.ctx.createGain();
      this.tireNoiseGain.gain.value = 0;
      tireSrc.connect(this.tireFilter);
      this.tireFilter.connect(this.tireNoiseGain);
      this.tireNoiseGain.connect(this.effectsGain);
      tireSrc.start();

      const rainSrc = this.ctx.createBufferSource();
      rainSrc.buffer = buf;
      rainSrc.loop = true;
      const rainFilter = this.ctx.createBiquadFilter();
      rainFilter.type = 'highpass';
      rainFilter.frequency.value = 2100;
      this.rainNoiseGain = this.ctx.createGain();
      this.rainNoiseGain.gain.value = 0;
      rainSrc.connect(rainFilter);
      rainFilter.connect(this.rainNoiseGain);
      this.rainNoiseGain.connect(this.effectsGain);
      rainSrc.start();

      // Police siren
      this.sirenOsc = this.ctx.createOscillator();
      this.sirenOsc.type = 'triangle';
      this.sirenGain = this.ctx.createGain();
      this.sirenGain.gain.value = 0;
      this.sirenOsc.connect(this.sirenGain);
      this.sirenGain.connect(this.effectsGain);
      this.sirenOsc.start();

      this.applyVolumes();
      this.startAmbientSynth();
      this.unlocked = true;
    } catch {
      // Gracefully skip audio on restricted devices
    }
  }

  private startAmbientSynth(): void {
    if (this.musicInterval !== null || typeof window === 'undefined') return;
    const bassNotes = [55, 55, 65.41, 73.42, 55, 55, 82.41, 73.42]; // A1-centered dark nightline pulse
    this.musicInterval = window.setInterval(() => {
      if (!this.ctx || !this.musicGain || this.settings.muted || this.settings.musicVolume <= 0.02) return;
      if (this.ctx.state !== 'running') return;
      const now = this.ctx.currentTime;
      const freq = bassNotes[this.beatStep % bassNotes.length];
      const osc = this.ctx.createOscillator();
      const g = this.ctx.createGain();
      const flt = this.ctx.createBiquadFilter();
      osc.type = 'sawtooth';
      osc.frequency.setValueAtTime(freq, now);
      flt.type = 'lowpass';
      flt.frequency.setValueAtTime(340, now);
      flt.frequency.exponentialRampToValueAtTime(140, now + 0.22);
      g.gain.setValueAtTime(0.08, now);
      g.gain.exponentialRampToValueAtTime(0.001, now + 0.26);
      osc.connect(flt);
      flt.connect(g);
      g.connect(this.musicGain);
      osc.start(now);
      osc.stop(now + 0.27);
      this.beatStep += 1;
    }, 290);
  }

  public updateSettings(s: GameSettings): void {
    this.settings = s;
    this.applyVolumes();
  }

  private applyVolumes(): void {
    if (!this.ctx || !this.masterGain || !this.engineGain || !this.effectsGain || !this.musicGain) return;
    const now = this.ctx.currentTime;
    const m = this.settings.muted ? 0 : this.settings.masterVolume;
    this.masterGain.gain.setTargetAtTime(m, now, 0.05);
    this.engineGain.gain.setTargetAtTime(this.settings.engineVolume, now, 0.05);
    this.effectsGain.gain.setTargetAtTime(this.settings.effectsVolume, now, 0.05);
    this.musicGain.gain.setTargetAtTime(this.settings.musicVolume * 0.45, now, 0.08);
  }

  public updateFrame(params: {
    spec: VehicleSpec;
    rpm: number;
    turboSpool: number;
    isDrifting: boolean;
    driftIntensity: number;
    nitrousActive: boolean;
    heatLevel: number;
    active: boolean;
    rainIntensity: number;
    time: number;
  }): void {
    if (!this.ctx || !this.unlocked || !this.osc1 || !this.osc2) return;
    if (this.ctx.state === 'suspended' && params.active) {
      this.ctx.resume().catch(() => {});
    }
    const now = this.ctx.currentTime;
    const rpmRatio = Math.max(0, Math.min(1.15, params.rpm / Math.max(1, params.spec.handling.redlineRpm)));
    const fBase = params.spec.handling.engineFreqBase;
    const f = fBase * (0.65 + rpmRatio * 2.55);

    this.osc1.frequency.setTargetAtTime(f, now, 0.04);
    this.osc2.frequency.setTargetAtTime(f * params.spec.handling.engineHarmonic * 0.5, now, 0.04);

    if (this.engineGain) {
      const target = params.active ? this.settings.engineVolume * (0.45 + rpmRatio * 0.55) : 0;
      this.engineGain.gain.setTargetAtTime(target, now, 0.08);
    }

    if (this.turboOsc && this.turboGain) {
      this.turboOsc.frequency.setTargetAtTime(900 + params.turboSpool * 2600 + (params.nitrousActive ? 800 : 0), now, 0.06);
      this.turboGain.gain.setTargetAtTime(
        params.active ? (params.turboSpool * 0.04 + (params.nitrousActive ? 0.075 : 0)) : 0,
        now,
        0.05,
      );
    }

    if (this.tireNoiseGain) {
      const squeal = params.active && params.isDrifting ? Math.min(0.14, params.driftIntensity * 0.14) : 0;
      this.tireNoiseGain.gain.setTargetAtTime(squeal, now, 0.05);
    }

    if (this.rainNoiseGain) {
      this.rainNoiseGain.gain.setTargetAtTime(params.active ? params.rainIntensity * 0.06 : 0, now, 0.25);
    }

    if (this.sirenOsc && this.sirenGain) {
      if (params.active && params.heatLevel >= 1) {
        const wail = 640 + Math.sin(params.time * 4.6) * 260;
        this.sirenOsc.frequency.setTargetAtTime(wail, now, 0.06);
        this.sirenGain.gain.setTargetAtTime(Math.min(0.055, 0.02 + params.heatLevel * 0.008), now, 0.1);
      } else {
        this.sirenGain.gain.setTargetAtTime(0, now, 0.12);
      }
    }
  }

  public playShiftPop(): void {
    if (!this.ctx || !this.effectsGain || this.settings.muted) return;
    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const g = this.ctx.createGain();
    osc.type = 'sawtooth';
    osc.frequency.setValueAtTime(140, now);
    osc.frequency.exponentialRampToValueAtTime(42, now + 0.09);
    g.gain.setValueAtTime(0.14, now);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.1);
    osc.connect(g);
    g.connect(this.effectsGain);
    osc.start(now);
    osc.stop(now + 0.11);
  }

  public playCollision(intensity: number): void {
    if (!this.ctx || !this.effectsGain || this.settings.muted) return;
    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const g = this.ctx.createGain();
    osc.type = 'triangle';
    const power = Math.max(0.15, Math.min(1, intensity / 25));
    osc.frequency.setValueAtTime(110, now);
    osc.frequency.exponentialRampToValueAtTime(32, now + 0.18);
    g.gain.setValueAtTime(0.28 * power, now);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.2);
    osc.connect(g);
    g.connect(this.effectsGain);
    osc.start(now);
    osc.stop(now + 0.22);
  }

  public playCountdownBeep(isGo = false): void {
    if (!this.ctx || !this.effectsGain || this.settings.muted) return;
    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const g = this.ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(isGo ? 880 : 440, now);
    g.gain.setValueAtTime(0.16, now);
    g.gain.exponentialRampToValueAtTime(0.001, now + (isGo ? 0.36 : 0.18));
    osc.connect(g);
    g.connect(this.effectsGain);
    osc.start(now);
    osc.stop(now + (isGo ? 0.38 : 0.2));
  }

  public playUiClick(): void {
    if (!this.ctx || !this.effectsGain || this.settings.muted) return;
    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const g = this.ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(620, now);
    osc.frequency.exponentialRampToValueAtTime(420, now + 0.045);
    g.gain.setValueAtTime(0.06, now);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.05);
    osc.connect(g);
    g.connect(this.effectsGain);
    osc.start(now);
    osc.stop(now + 0.06);
  }

  public playResultCue(won: boolean): void {
    if (!this.ctx || !this.effectsGain || this.settings.muted) return;
    const notes = won ? [523.25, 659.25, 783.99, 1046.5] : [349.23, 311.13, 261.63];
    notes.forEach((n, idx) => {
      if (!this.ctx || !this.effectsGain) return;
      const now = this.ctx.currentTime + idx * 0.11;
      const osc = this.ctx.createOscillator();
      const g = this.ctx.createGain();
      osc.type = won ? 'triangle' : 'sawtooth';
      osc.frequency.setValueAtTime(n, now);
      g.gain.setValueAtTime(0.11, now);
      g.gain.exponentialRampToValueAtTime(0.001, now + 0.32);
      osc.connect(g);
      g.connect(this.effectsGain);
      osc.start(now);
      osc.stop(now + 0.34);
    });
  }

  public dispose(): void {
    if (this.musicInterval !== null && typeof window !== 'undefined') {
      window.clearInterval(this.musicInterval);
      this.musicInterval = null;
    }
    this.ctx?.close().catch(() => {});
    this.ctx = null;
    this.unlocked = false;
  }
}
