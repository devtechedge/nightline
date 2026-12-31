export type RadioChannelId = 'synthwave' | 'phonk' | 'ambient' | 'scanner' | 'off';

export interface RadioChannelDef {
  id: RadioChannelId;
  name: string;
  bpm: number;
  bassNotesHz: number[];
  padNotesHz: number[];
  energyBias: number;
}

export const RADIO_CHANNELS: RadioChannelDef[] = [
  {
    id: 'synthwave',
    name: 'FM 104.7 Vesper Synth',
    bpm: 118,
    bassNotesHz: [55, 55, 65.41, 73.42, 55, 49, 43.65, 49],
    padNotesHz: [220, 261.63, 329.63, 293.66],
    energyBias: 1.0,
  },
  {
    id: 'phonk',
    name: 'FM 88.3 Midnight Phonk',
    bpm: 132,
    bassNotesHz: [41.2, 41.2, 49, 41.2, 38.89, 38.89, 46.25, 41.2],
    padNotesHz: [164.81, 196, 220, 185],
    energyBias: 1.25,
  },
  {
    id: 'ambient',
    name: 'FM 96.1 Bayfront Ambient',
    bpm: 84,
    bassNotesHz: [65.41, 73.42, 82.41, 55],
    padNotesHz: [261.63, 329.63, 392.0, 440.0],
    energyBias: 0.45,
  },
  {
    id: 'scanner',
    name: 'VPD Tactical Scanner',
    bpm: 0,
    bassNotesHz: [],
    padNotesHz: [],
    energyBias: 0,
  },
  {
    id: 'off',
    name: 'Radio Off',
    bpm: 0,
    bassNotesHz: [],
    padNotesHz: [],
    energyBias: 0,
  },
];

export function nextRadioChannel(current: RadioChannelId): RadioChannelDef {
  const idx = RADIO_CHANNELS.findIndex((c) => c.id === current);
  return RADIO_CHANNELS[(idx + 1) % RADIO_CHANNELS.length];
}
