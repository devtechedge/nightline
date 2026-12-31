import type { VehicleSpec } from '@/lib/game/types';

export type EngineArchitecture = 'I4' | 'Boxer4' | 'I6' | 'V8' | 'V10' | 'V12' | 'Rotary' | 'EV';

export interface FiringOrderSynthProfile {
  arch: EngineArchitecture;
  fundamentalMult: number; // harmonic multiplier relative to RPM/60
  secondHarmonicMult: number;
  subMix: number;
  waveshaperDrive: number;
  crackleChance: number; // lift-off overrun burble/pop propensity
  whineFreqMult: number; // EV inverter or supercharger whine slope
}

/** Selects authentic harmonic synthesis recipe per vehicle spec. */
export function getEngineSynthProfile(spec: VehicleSpec): FiringOrderSynthProfile {
  if (spec.handling.isElectric) {
    return {
      arch: 'EV',
      fundamentalMult: 2.0,
      secondHarmonicMult: 5.5,
      subMix: 0.08,
      waveshaperDrive: 2,
      crackleChance: 0,
      whineFreqMult: 4.8,
    };
  }
  const cyl = spec.handling.cylinders;
  const id = spec.id.toLowerCase();
  if (id.includes('arashi') && cyl <= 4) {
    return {
      arch: 'Rotary',
      fundamentalMult: 3.0,
      secondHarmonicMult: 6.0,
      subMix: 0.14,
      waveshaperDrive: 26,
      crackleChance: 0.82,
      whineFreqMult: 0.4,
    };
  }
  if (cyl >= 12) {
    return {
      arch: 'V12',
      fundamentalMult: 6.0,
      secondHarmonicMult: 9.0,
      subMix: 0.22,
      waveshaperDrive: 18,
      crackleChance: 0.55,
      whineFreqMult: 0.8,
    };
  }
  if (cyl >= 10) {
    return {
      arch: 'V10',
      fundamentalMult: 5.0,
      secondHarmonicMult: 7.5,
      subMix: 0.24,
      waveshaperDrive: 24,
      crackleChance: 0.65,
      whineFreqMult: 0.7,
    };
  }
  if (cyl === 8) {
    return {
      arch: 'V8',
      fundamentalMult: 4.0,
      secondHarmonicMult: 2.0, // deep cross-plane burble
      subMix: 0.46,
      waveshaperDrive: 32,
      crackleChance: 0.74,
      whineFreqMult: 0.9,
    };
  }
  if (cyl === 6) {
    return {
      arch: 'I6',
      fundamentalMult: 3.0,
      secondHarmonicMult: 4.5,
      subMix: 0.28,
      waveshaperDrive: 20,
      crackleChance: 0.58,
      whineFreqMult: 0.65,
    };
  }
  if (id.includes('kestrel') || id.includes('boxer')) {
    return {
      arch: 'Boxer4',
      fundamentalMult: 2.0,
      secondHarmonicMult: 1.5, // unequal-length header rumble
      subMix: 0.36,
      waveshaperDrive: 28,
      crackleChance: 0.78,
      whineFreqMult: 0.7,
    };
  }
  return {
    arch: 'I4',
    fundamentalMult: 2.0,
    secondHarmonicMult: 4.0,
    subMix: 0.24,
    waveshaperDrive: 18,
    crackleChance: 0.48,
    whineFreqMult: 0.5,
  };
}

/** Acoustic zone profile driving convolution reverb send & low-pass damping. */
export function getAcousticZoneParams(tunnelFactor: number, inCockpit: boolean): {
  reverbSend: number;
  cockpitCutoffHz: number;
} {
  const tf = Math.max(0, Math.min(1, tunnelFactor));
  return {
    reverbSend: Math.min(0.68, 0.14 + tf * 0.52),
    cockpitCutoffHz: inCockpit ? Math.max(1600, 2600 - tf * 400) : 18000,
  };
}
