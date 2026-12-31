import type { GameSettings, SurfaceType, VehicleSpec } from '@/lib/game/types';

function makeSaturationCurve(amount = 24): Float32Array<ArrayBuffer> {
  const samples = 256;
  const buf = new ArrayBuffer(samples * 4);
  const curve = new Float32Array(buf);
  const k = Math.max(1, amount);
  for (let i = 0; i < samples; i++) {
    const x = (i * 2) / samples - 1;
    curve[i] = ((3 + k) * x * 20 * (Math.PI / 180)) / (Math.PI + k * Math.abs(x));
  }
  return curve;
}

export class AudioEngine {
  private ctx: AudioContext | null = null;
  private masterGain: GainNode | null = null;
  private cockpitFilter: BiquadFilterNode | null = null;
  private engineGain: GainNode | null = null;
  private effectsGain: GainNode | null = null;
  private musicGain: GainNode | null = null;
  private reverbMixGain: GainNode | null = null;

  private osc1: OscillatorNode | null = null;
  private osc2: OscillatorNode | null = null;
  private subOsc: OscillatorNode | null = null;
  private engFilter: BiquadFilterNode | null = null;
  private engShaper: WaveShaperNode | null = null;
  private lastCategory: string = '';

  private turboOsc: OscillatorNode | null = null;
  private turboGain: GainNode | null = null;
  private gearboxOsc: OscillatorNode | null = null;
  private gearboxGain: GainNode | null = null;
  private tireNoiseGain: GainNode | null = null;
  private tireFilter: BiquadFilterNode | null = null;
  private surfaceNoiseGain: GainNode | null = null;
  private surfaceFilter: BiquadFilterNode | null = null;
  private rainNoiseGain: GainNode | null = null;

  private sirenVoices: Array<{ osc: OscillatorNode; gain: GainNode; panner: PannerNode | null }> = [];

  private rotorGain: GainNode | null = null;
  private hornOsc1: OscillatorNode | null = null;
  private hornOsc2: OscillatorNode | null = null;
  private hornGain: GainNode | null = null;

  private musicInterval: number | null = null;
  private unlocked = false;
  private beatStep = 0;
  private lastSpool = 0;
  private lastMusicEnergy = 0;
  private lastHeatLevel = 0;
  private radioEnabled = true;

  private settings: GameSettings = {
    masterVolume: 0.7,
    engineVolume: 0.65,
    effectsVolume: 0.75,
    musicVolume: 0.35,
    muted: false,
    quality: 'balanced',
    weather: 'day',
    difficulty: 'street',
    manualTransmission: false,
    speedUnit: 'kmh',
    showMinimap: true,
    showDevDiagnostics: false,
    mobileControlsMode: 'auto',
    cameraShakeScale: 1,
    hudDensity: 'standard',
    rubberBanding: true,
    radioEnabled: true,
    aiRadioEnabled: false,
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
      const AudioCtx =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      if (!AudioCtx) return;
      this.ctx = new AudioCtx();
      this.masterGain = this.ctx.createGain();
      this.engineGain = this.ctx.createGain();
      this.effectsGain = this.ctx.createGain();
      this.musicGain = this.ctx.createGain();

      this.cockpitFilter = this.ctx.createBiquadFilter();
      this.cockpitFilter.type = 'lowpass';
      this.cockpitFilter.frequency.value = 18000;
      this.cockpitFilter.Q.value = 0.7;

      this.engineGain.connect(this.cockpitFilter);
      this.effectsGain.connect(this.cockpitFilter);
      this.cockpitFilter.connect(this.masterGain);
      this.musicGain.connect(this.masterGain);
      this.masterGain.connect(this.ctx.destination);

      // Short procedural convolution reverb bus for tunnels, alleys, and hangars
      if (this.ctx.createConvolver) {
        const irLen = Math.floor(this.ctx.sampleRate * 0.55);
        const irBuf = this.ctx.createBuffer(2, irLen, this.ctx.sampleRate);
        for (let ch = 0; ch < 2; ch++) {
          const chData = irBuf.getChannelData(ch);
          for (let i = 0; i < irLen; i++) {
            const decay = Math.pow(1 - i / irLen, 2.8);
            const n = Math.sin(i * 12.9898 + ch * 78.233) * 43758.5453;
            const noise = (n - Math.floor(n)) * 2 - 1;
            chData[i] = noise * decay * 0.35;
          }
        }
        const convolver = this.ctx.createConvolver();
        convolver.buffer = irBuf;
        this.reverbMixGain = this.ctx.createGain();
        this.reverbMixGain.gain.value = 0;
        this.engineGain.connect(convolver);
        this.effectsGain.connect(convolver);
        convolver.connect(this.reverbMixGain);
        this.reverbMixGain.connect(this.masterGain);
      }

      // Multi-oscillator saturated engine synthesizer
      this.osc1 = this.ctx.createOscillator();
      this.osc2 = this.ctx.createOscillator();
      this.subOsc = this.ctx.createOscillator();
      this.osc1.type = 'sawtooth';
      this.osc2.type = 'triangle';
      this.subOsc.type = 'sine';

      this.engShaper = this.ctx.createWaveShaper();
      this.engShaper.curve = makeSaturationCurve(22);

      this.engFilter = this.ctx.createBiquadFilter();
      this.engFilter.type = 'lowpass';
      this.engFilter.frequency.value = 680;
      this.engFilter.Q.value = 1.6;

      const oscSubGain = this.ctx.createGain();
      oscSubGain.gain.value = 0.14;
      const subGain = this.ctx.createGain();
      subGain.gain.value = 0.11;

      this.osc1.connect(this.engShaper);
      this.osc2.connect(this.engShaper);
      this.engShaper.connect(this.engFilter);
      this.engFilter.connect(oscSubGain);
      this.subOsc.connect(subGain);
      subGain.connect(this.engineGain);
      oscSubGain.connect(this.engineGain);
      this.osc1.start();
      this.osc2.start();
      this.subOsc.start();

      // Turbo whine
      this.turboOsc = this.ctx.createOscillator();
      this.turboOsc.type = 'sine';
      this.turboGain = this.ctx.createGain();
      this.turboGain.gain.value = 0;
      this.turboOsc.connect(this.turboGain);
      this.turboGain.connect(this.engineGain);
      this.turboOsc.start();

      // Straight-cut gearbox whine scaled by transmission upgrade tier
      this.gearboxOsc = this.ctx.createOscillator();
      this.gearboxOsc.type = 'triangle';
      this.gearboxGain = this.ctx.createGain();
      this.gearboxGain.gain.value = 0;
      this.gearboxOsc.connect(this.gearboxGain);
      this.gearboxGain.connect(this.engineGain);
      this.gearboxOsc.start();

      // Shared white noise buffer for tire squeal, surface grit, rain & chopper rotor
      const sampleRate = this.ctx.sampleRate;
      const buf = this.ctx.createBuffer(1, sampleRate * 2, sampleRate);
      const data = buf.getChannelData(0);
      for (let i = 0; i < data.length; i++) data[i] = Math.random() * 2 - 1;

      const tireSrc = this.ctx.createBufferSource();
      tireSrc.buffer = buf;
      tireSrc.loop = true;
      this.tireFilter = this.ctx.createBiquadFilter();
      this.tireFilter.type = 'bandpass';
      this.tireFilter.frequency.value = 1480;
      this.tireFilter.Q.value = 4.2;
      this.tireNoiseGain = this.ctx.createGain();
      this.tireNoiseGain.gain.value = 0;
      tireSrc.connect(this.tireFilter);
      this.tireFilter.connect(this.tireNoiseGain);
      this.tireNoiseGain.connect(this.effectsGain);
      tireSrc.start();

      const surfSrc = this.ctx.createBufferSource();
      surfSrc.buffer = buf;
      surfSrc.loop = true;
      this.surfaceFilter = this.ctx.createBiquadFilter();
      this.surfaceFilter.type = 'bandpass';
      this.surfaceFilter.frequency.value = 500;
      this.surfaceFilter.Q.value = 1.2;
      this.surfaceNoiseGain = this.ctx.createGain();
      this.surfaceNoiseGain.gain.value = 0;
      surfSrc.connect(this.surfaceFilter);
      this.surfaceFilter.connect(this.surfaceNoiseGain);
      this.surfaceNoiseGain.connect(this.effectsGain);
      surfSrc.start();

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

      // Helicopter rotor low-pass thump
      const rotorSrc = this.ctx.createBufferSource();
      rotorSrc.buffer = buf;
      rotorSrc.loop = true;
      const rotorFilter = this.ctx.createBiquadFilter();
      rotorFilter.type = 'lowpass';
      rotorFilter.frequency.value = 180;
      this.rotorGain = this.ctx.createGain();
      this.rotorGain.gain.value = 0;
      rotorSrc.connect(rotorFilter);
      rotorFilter.connect(this.rotorGain);
      this.rotorGain.connect(this.effectsGain);
      rotorSrc.start();

      // 3 pooled 3D spatialized Doppler police sirens (wail / yelp / hi-lo)
      this.sirenVoices = [];
      for (let i = 0; i < 3; i++) {
        const osc = this.ctx.createOscillator();
        osc.type = i === 1 ? 'sawtooth' : 'triangle';
        const gain = this.ctx.createGain();
        gain.gain.value = 0;
        let panner: PannerNode | null = null;
        if (this.ctx.createPanner) {
          panner = this.ctx.createPanner();
          panner.panningModel = 'equalpower';
          panner.distanceModel = 'inverse';
          panner.refDistance = 18;
          panner.maxDistance = 260;
          osc.connect(gain);
          gain.connect(panner);
          panner.connect(this.effectsGain);
        } else {
          osc.connect(gain);
          gain.connect(this.effectsGain);
        }
        osc.start();
        this.sirenVoices.push({ osc, gain, panner });
      }

      // Dual-tone street car horn
      this.hornOsc1 = this.ctx.createOscillator();
      this.hornOsc2 = this.ctx.createOscillator();
      this.hornOsc1.type = 'sawtooth';
      this.hornOsc2.type = 'sawtooth';
      this.hornOsc1.frequency.value = 415;
      this.hornOsc2.frequency.value = 518;
      const hornFilter = this.ctx.createBiquadFilter();
      hornFilter.type = 'lowpass';
      hornFilter.frequency.value = 1600;
      this.hornGain = this.ctx.createGain();
      this.hornGain.gain.value = 0;
      this.hornOsc1.connect(hornFilter);
      this.hornOsc2.connect(hornFilter);
      hornFilter.connect(this.hornGain);
      this.hornGain.connect(this.effectsGain);
      this.hornOsc1.start();
      this.hornOsc2.start();

      this.applyVolumes();
      this.startAmbientSynth();
      this.unlocked = true;
    } catch {
      // Gracefully skip audio on restricted devices
    }
  }

  private configureCategoryVoice(category: VehicleSpec['category']): void {
    if (!this.osc1 || !this.osc2 || !this.engShaper || category === this.lastCategory) return;
    this.lastCategory = category;
    if (category === 'muscle') {
      this.osc1.type = 'sawtooth';
      this.osc2.type = 'square';
      this.engShaper.curve = makeSaturationCurve(40);
    } else if (category === 'motorcycle') {
      this.osc1.type = 'sawtooth';
      this.osc2.type = 'sawtooth';
      this.engShaper.curve = makeSaturationCurve(32);
    } else if (category === 'hypercar') {
      this.osc1.type = 'sawtooth';
      this.osc2.type = 'sawtooth';
      this.engShaper.curve = makeSaturationCurve(36);
    } else if (category === 'supercar' || category === 'track-car') {
      this.osc1.type = 'sawtooth';
      this.osc2.type = 'triangle';
      this.engShaper.curve = makeSaturationCurve(28);
    } else if (category === 'jdm-coupe') {
      this.osc1.type = 'sawtooth';
      this.osc2.type = 'square';
      this.engShaper.curve = makeSaturationCurve(24);
    } else if (category === 'grand-tourer') {
      this.osc1.type = 'triangle';
      this.osc2.type = 'sawtooth';
      this.engShaper.curve = makeSaturationCurve(26);
    } else if (category === 'light-coupe') {
      this.osc1.type = 'sawtooth';
      this.osc2.type = 'triangle';
      this.engShaper.curve = makeSaturationCurve(20);
    } else {
      this.osc1.type = 'sawtooth';
      this.osc2.type = 'triangle';
      this.engShaper.curve = makeSaturationCurve(18);
    }
  }

  private startAmbientSynth(): void {
    if (this.musicInterval !== null || typeof window === 'undefined') return;
    const bassNotes = [55, 55, 65.41, 73.42, 55, 55, 82.41, 73.42];
    const arpNotes = [220, 261.63, 329.63, 392.0, 440, 392.0, 329.63, 293.66];
    this.musicInterval = window.setInterval(() => {
      if (
        !this.ctx ||
        !this.musicGain ||
        !this.radioEnabled ||
        this.settings.muted ||
        this.settings.musicVolume <= 0.02
      ) {
        return;
      }
      if (this.ctx.state !== 'running') return;
      const now = this.ctx.currentTime;
      const step = this.beatStep % 8;

      // Bass stem
      const freq = bassNotes[step];
      const osc = this.ctx.createOscillator();
      const g = this.ctx.createGain();
      const flt = this.ctx.createBiquadFilter();
      osc.type = 'sawtooth';
      osc.frequency.setValueAtTime(freq, now);
      flt.type = 'lowpass';
      flt.frequency.setValueAtTime(320 + this.lastMusicEnergy * 240, now);
      flt.frequency.exponentialRampToValueAtTime(140, now + 0.22);
      g.gain.setValueAtTime(0.075, now);
      g.gain.exponentialRampToValueAtTime(0.001, now + 0.26);
      osc.connect(flt);
      flt.connect(g);
      g.connect(this.musicGain);
      osc.start(now);
      osc.stop(now + 0.27);

      // Synthwave arp stem kicks in at high speed or pursuit
      if (this.lastMusicEnergy > 0.35 || this.lastHeatLevel >= 1) {
        const arp = this.ctx.createOscillator();
        const ag = this.ctx.createGain();
        arp.type = 'triangle';
        arp.frequency.setValueAtTime(arpNotes[(this.beatStep * 2) % arpNotes.length], now);
        ag.gain.setValueAtTime(0.025 + this.lastMusicEnergy * 0.015, now);
        ag.gain.exponentialRampToValueAtTime(0.001, now + 0.16);
        arp.connect(ag);
        ag.connect(this.musicGain);
        arp.start(now);
        arp.stop(now + 0.18);
      }

      // Soft kick pulse on beats 0 & 4 during races/pursuits
      if ((step === 0 || step === 4) && (this.lastMusicEnergy > 0.45 || this.lastHeatLevel >= 2)) {
        const kick = this.ctx.createOscillator();
        const kg = this.ctx.createGain();
        kick.type = 'sine';
        kick.frequency.setValueAtTime(125, now);
        kick.frequency.exponentialRampToValueAtTime(38, now + 0.11);
        kg.gain.setValueAtTime(0.09, now);
        kg.gain.exponentialRampToValueAtTime(0.001, now + 0.13);
        kick.connect(kg);
        kg.connect(this.musicGain);
        kick.start(now);
        kick.stop(now + 0.14);
      }

      // 4th adaptive stem: warm filtered lead pad during high-speed runs or Heat 3+
      if (step % 4 === 0 && (this.lastHeatLevel >= 3 || this.lastMusicEnergy > 0.72)) {
        const padNotes = [110, 130.81, 164.81, 146.83];
        const pad = this.ctx.createOscillator();
        const pf = this.ctx.createBiquadFilter();
        const pg = this.ctx.createGain();
        pad.type = 'sawtooth';
        pad.frequency.setValueAtTime(padNotes[(this.beatStep >> 2) % padNotes.length], now);
        pf.type = 'lowpass';
        pf.frequency.setValueAtTime(620 + this.lastMusicEnergy * 420, now);
        pg.gain.setValueAtTime(0.001, now);
        pg.gain.linearRampToValueAtTime(0.028, now + 0.18);
        pg.gain.exponentialRampToValueAtTime(0.001, now + 0.92);
        pad.connect(pf);
        pf.connect(pg);
        pg.connect(this.musicGain);
        pad.start(now);
        pad.stop(now + 0.95);
      }

      this.beatStep += 1;
    }, 260);
  }

  public setRadioEnabled(enabled: boolean): void {
    this.radioEnabled = enabled;
  }

  public updateSettings(s: GameSettings): void {
    this.settings = s;
    this.radioEnabled = s.radioEnabled ?? true;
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
    speedKmh?: number;
    surface?: SurfaceType;
    nearestPoliceOffset?: { dx: number; dz: number; archetype?: string } | null;
    policeOffsets?: Array<{ dx: number; dz: number; archetype?: string }>;
    chopperActive?: boolean;
    hornActive?: boolean;
    turboTier?: number;
    gearboxTier?: number;
    inCover?: boolean;
    inCockpit?: boolean;
  }): void {
    if (!this.ctx || !this.unlocked || !this.osc1 || !this.osc2) return;
    if (this.ctx.state === 'suspended' && params.active) {
      this.ctx.resume().catch(() => {});
    }
    this.configureCategoryVoice(params.spec.category);

    const now = this.ctx.currentTime;
    const rpmRatio = Math.max(0, Math.min(1.15, params.rpm / Math.max(1, params.spec.handling.redlineRpm)));
    const speedRatio = Math.min(1, (params.speedKmh ?? 0) / 280);
    this.lastMusicEnergy = speedRatio;
    this.lastHeatLevel = params.heatLevel;

    // Smooth cockpit acoustic low-pass EQ damping
    if (this.cockpitFilter) {
      const targetCutoff = params.inCockpit ? 2150 : 18000;
      this.cockpitFilter.frequency.setTargetAtTime(targetCutoff, now, 0.08);
    }

    const isEv = Boolean(params.spec.handling.isElectric);
    if (isEv) {
      // Electric hyper-GT clean dual-harmonic inverter whine
      const invFreq = 210 + speedRatio * 1450 + (params.nitrousActive ? 380 : 0);
      this.osc1.type = 'sine';
      this.osc2.type = 'triangle';
      this.osc1.frequency.setTargetAtTime(invFreq, now, 0.03);
      this.osc2.frequency.setTargetAtTime(invFreq * 1.5, now, 0.03);
      if (this.subOsc) this.subOsc.frequency.setTargetAtTime(110 + speedRatio * 240, now, 0.04);
      if (this.engFilter) this.engFilter.frequency.setTargetAtTime(2200 + speedRatio * 3400, now, 0.05);
      if (this.engineGain) {
        const target = params.active ? this.settings.engineVolume * (0.14 + speedRatio * 0.42) : 0;
        this.engineGain.gain.setTargetAtTime(target, now, 0.07);
      }
    } else {
      const fBase = params.spec.handling.engineFreqBase;
      const f = fBase * (0.65 + rpmRatio * 2.55);
      this.osc1.frequency.setTargetAtTime(f, now, 0.035);
      this.osc2.frequency.setTargetAtTime(f * params.spec.handling.engineHarmonic * 0.5, now, 0.035);
      if (this.subOsc) this.subOsc.frequency.setTargetAtTime(f * 0.5, now, 0.04);
      if (this.engFilter) {
        this.engFilter.frequency.setTargetAtTime(420 + rpmRatio * 1850 + (params.nitrousActive ? 650 : 0), now, 0.05);
      }
      if (this.engineGain) {
        const target = params.active ? this.settings.engineVolume * (0.42 + rpmRatio * 0.58) : 0;
        this.engineGain.gain.setTargetAtTime(target, now, 0.07);
      }
    }

    // Turbo spool + blow-off flutter trigger on sharp lift-off (scaled by turbo upgrade tier)
    if (!isEv && this.lastSpool > 0.62 && params.turboSpool < 0.34 && params.active) {
      this.playTurboFlutter(this.lastSpool, params.turboTier ?? 0);
    }
    this.lastSpool = isEv ? 0 : params.turboSpool;

    if (this.reverbMixGain) {
      this.reverbMixGain.gain.setTargetAtTime(params.active && params.inCover ? 0.28 : 0.03, now, 0.2);
    }

    if (this.turboOsc && this.turboGain) {
      this.turboOsc.frequency.setTargetAtTime(920 + params.turboSpool * 2650 + (params.nitrousActive ? 800 : 0), now, 0.06);
      this.turboGain.gain.setTargetAtTime(
        params.active && !isEv ? params.turboSpool * 0.042 + (params.nitrousActive ? 0.075 : 0) : 0,
        now,
        0.05,
      );
    }

    // Straight-cut gearbox whine scales with transmission upgrade tier and speed
    if (this.gearboxOsc && this.gearboxGain) {
      const gbTier = Math.max(0, Math.min(3, params.gearboxTier ?? 0));
      const whineGain = params.active && gbTier >= 1 ? (0.008 + gbTier * 0.009) * speedRatio : 0;
      this.gearboxOsc.frequency.setTargetAtTime(480 + speedRatio * 1850 + gbTier * 140, now, 0.04);
      this.gearboxGain.gain.setTargetAtTime(whineGain, now, 0.06);
    }

    // Tire squeal
    if (this.tireNoiseGain) {
      const squeal = params.active && params.isDrifting ? Math.min(0.14, params.driftIntensity * 0.14) : 0;
      this.tireNoiseGain.gain.setTargetAtTime(squeal, now, 0.05);
    }

    // Surface audio feedback (wet hiss, gravel crunch, steel hum, rumble strip)
    if (this.surfaceNoiseGain && this.surfaceFilter) {
      let sVol = 0;
      let sFreq = 500;
      if (params.active && speedRatio > 0.08) {
        if (params.surface === 'puddle' || params.surface === 'wet-tarmac') {
          sFreq = 1950;
          sVol = speedRatio * (params.surface === 'puddle' ? 0.09 : 0.045);
        } else if (params.surface === 'gravel') {
          sFreq = 680;
          sVol = speedRatio * 0.085;
        } else if (params.surface === 'steel-grating') {
          sFreq = 320;
          sVol = speedRatio * 0.07;
        } else if (params.surface === 'rumble-strip') {
          sFreq = 140;
          sVol = speedRatio * 0.11;
        }
      }
      this.surfaceFilter.frequency.setTargetAtTime(sFreq, now, 0.08);
      this.surfaceNoiseGain.gain.setTargetAtTime(sVol, now, 0.06);
    }

    if (this.rainNoiseGain) {
      this.rainNoiseGain.gain.setTargetAtTime(params.active ? params.rainIntensity * 0.06 : 0, now, 0.25);
    }

    // Helicopter rotor pulsing
    if (this.rotorGain) {
      const pulse = params.chopperActive && params.active ? (0.04 + Math.max(0, Math.sin(params.time * 28)) * 0.06) : 0;
      this.rotorGain.gain.setTargetAtTime(pulse, now, 0.04);
    }

    // Up to 3 pooled 3D spatialized Doppler police sirens (wail / yelp / hi-lo)
    const offsets =
      params.policeOffsets && params.policeOffsets.length > 0
        ? params.policeOffsets
        : params.nearestPoliceOffset
          ? [params.nearestPoliceOffset]
          : [];
    for (let i = 0; i < this.sirenVoices.length; i++) {
      const v = this.sirenVoices[i];
      const off = offsets[i];
      if (params.active && params.heatLevel >= 1 && off) {
        const arch = off.archetype;
        const rawFreq =
          arch === 'enforcer'
            ? 560 + Math.sin(params.time * 13.5 + i) * 320 // rapid yelp
            : arch === 'phantom'
              ? Math.sin(params.time * 5.2 + i) > 0
                ? 880
                : 620 // hi-lo
              : 640 + Math.sin(params.time * 4.6 + i * 1.4) * 260; // interceptor wail
        let doppler = 1.0;
        let atten = 1.0;
        const dist = Math.hypot(off.dx, off.dz);
        if (v.panner) {
          v.panner.positionX.value = Math.max(-180, Math.min(180, off.dx));
          v.panner.positionZ.value = Math.max(-180, Math.min(180, off.dz));
          doppler = Math.max(0.86, Math.min(1.14, 1.06 - dist * 0.0008));
        }
        atten = Math.max(0.15, 1 - dist / 240);
        v.osc.frequency.setTargetAtTime(rawFreq * doppler, now, 0.05);
        v.gain.gain.setTargetAtTime(
          Math.min(0.055, (0.018 + params.heatLevel * 0.007) * atten * (i === 0 ? 1 : 0.65)),
          now,
          0.1,
        );
      } else {
        v.gain.gain.setTargetAtTime(0, now, 0.12);
      }
    }

    // Car horn
    if (this.hornGain) {
      this.hornGain.gain.setTargetAtTime(params.hornActive && params.active ? 0.11 : 0, now, 0.02);
    }
  }

  public playTurboFlutter(spoolStrength = 0.8, turboTier = 0): void {
    if (!this.ctx || !this.effectsGain || this.settings.muted) return;
    const now = this.ctx.currentTime;
    const clampedTier = Math.max(0, Math.min(3, Math.round(turboTier)));
    const pulses = Math.min(5, (spoolStrength > 0.8 ? 3 : 2) + (clampedTier >= 2 ? 1 : 0) + (clampedTier >= 3 ? 1 : 0));
    const spacing = clampedTier >= 2 ? 0.056 : 0.068;
    for (let i = 0; i < pulses; i++) {
      const t = now + i * spacing;
      const osc = this.ctx.createOscillator();
      const g = this.ctx.createGain();
      osc.type = 'sine';
      const baseHz = 1520 + clampedTier * 180 - i * 210;
      osc.frequency.setValueAtTime(Math.max(760, baseHz), t);
      osc.frequency.exponentialRampToValueAtTime(Math.max(540, baseHz * 0.6), t + 0.05);
      g.gain.setValueAtTime((0.036 + clampedTier * 0.008) * spoolStrength * Math.pow(0.84, i), t);
      g.gain.exponentialRampToValueAtTime(0.001, t + 0.055);
      osc.connect(g);
      g.connect(this.effectsGain);
      osc.start(t);
      osc.stop(t + 0.06);
    }
  }

  public playBackfire(): void {
    if (!this.ctx || !this.effectsGain || this.settings.muted) return;
    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const g = this.ctx.createGain();
    osc.type = 'square';
    osc.frequency.setValueAtTime(190, now);
    osc.frequency.exponentialRampToValueAtTime(38, now + 0.075);
    g.gain.setValueAtTime(0.11, now);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.08);
    osc.connect(g);
    g.connect(this.effectsGain);
    osc.start(now);
    osc.stop(now + 0.085);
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

  public playCollision(
    intensity: number,
    material: 'metal' | 'concrete' | 'wood' | 'glass' | 'guardrail' = 'metal',
  ): void {
    if (!this.ctx || !this.effectsGain || this.settings.muted) return;
    const now = this.ctx.currentTime;
    const power = Math.max(0.15, Math.min(1, intensity / 25));

    // Base impact thump
    const osc = this.ctx.createOscillator();
    const g = this.ctx.createGain();
    if (material === 'concrete') {
      osc.type = 'sine';
      osc.frequency.setValueAtTime(92, now);
      osc.frequency.exponentialRampToValueAtTime(24, now + 0.18);
      g.gain.setValueAtTime(0.32 * power, now);
    } else if (material === 'wood') {
      osc.type = 'square';
      osc.frequency.setValueAtTime(260, now);
      osc.frequency.exponentialRampToValueAtTime(55, now + 0.14);
      g.gain.setValueAtTime(0.18 * power, now);
    } else if (material === 'guardrail') {
      osc.type = 'sawtooth';
      osc.frequency.setValueAtTime(420, now);
      osc.frequency.exponentialRampToValueAtTime(160, now + 0.24);
      g.gain.setValueAtTime(0.19 * power, now);
    } else if (material === 'glass') {
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(2150, now);
      osc.frequency.exponentialRampToValueAtTime(780, now + 0.16);
      g.gain.setValueAtTime(0.14 * power, now);
    } else {
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(118, now);
      osc.frequency.exponentialRampToValueAtTime(30, now + 0.2);
      g.gain.setValueAtTime(0.28 * power, now);
    }
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.24);
    osc.connect(g);
    g.connect(this.effectsGain);
    osc.start(now);
    osc.stop(now + 0.26);

    // Metallic/glass high harmonic ring layer
    if (material === 'metal' || material === 'guardrail' || material === 'glass') {
      const overtone = this.ctx.createOscillator();
      const og = this.ctx.createGain();
      overtone.type = 'sine';
      overtone.frequency.setValueAtTime(material === 'glass' ? 3200 : 860, now);
      overtone.frequency.exponentialRampToValueAtTime(material === 'glass' ? 1400 : 320, now + 0.11);
      og.gain.setValueAtTime(0.08 * power, now);
      og.gain.exponentialRampToValueAtTime(0.001, now + 0.13);
      overtone.connect(og);
      og.connect(this.effectsGain);
      overtone.start(now);
      overtone.stop(now + 0.14);
    }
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

  public playThunder(): void {
    if (!this.ctx || !this.effectsGain || this.settings.muted) return;
    const now = this.ctx.currentTime;
    const duration = 2.6;
    const sampleRate = this.ctx.sampleRate;
    const frameCount = Math.floor(sampleRate * duration);
    const buffer = this.ctx.createBuffer(1, frameCount, sampleRate);
    const data = buffer.getChannelData(0);
    let lastOut = 0;
    for (let i = 0; i < frameCount; i++) {
      const white = Math.random() * 2 - 1;
      // Soft brown-noise integration for low atmospheric rumble
      lastOut = (lastOut + 0.04 * white) / 1.04;
      const t = i / frameCount;
      const swell = Math.sin(Math.min(1, t * 4.5) * Math.PI * 0.5);
      const secondary = 1 + 0.32 * Math.sin(t * Math.PI * 5.2) * (1 - t);
      data[i] = lastOut * 3.4 * swell * secondary;
    }

    const src = this.ctx.createBufferSource();
    src.buffer = buffer;

    const filter = this.ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.setValueAtTime(260, now);
    filter.frequency.exponentialRampToValueAtTime(65, now + duration);
    filter.Q.setValueAtTime(0.8, now);

    const g = this.ctx.createGain();
    g.gain.setValueAtTime(0.001, now);
    g.gain.linearRampToValueAtTime(0.22, now + 0.28);
    g.gain.exponentialRampToValueAtTime(0.08, now + 1.25);
    g.gain.exponentialRampToValueAtTime(0.001, now + duration);

    src.connect(filter);
    filter.connect(g);
    g.connect(this.effectsGain);
    src.start(now);
    src.stop(now + duration + 0.05);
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
