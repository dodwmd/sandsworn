type TonalOscillator = "sine" | "square" | "saw";

interface Adsr {
  attack: number;
  decay: number;
  sustain: number;
  release: number;
}

interface CueShape {
  adsr: Adsr;
  durationSeconds: number;
  gain: number;
}

interface TonalCue extends CueShape {
  oscillator: TonalOscillator;
  startHz: number;
  endHz: number;
}

interface NoiseCue extends CueShape {
  oscillator: "noise";
}

export type CueDefinition = TonalCue | NoiseCue;

export const CUE_DEFINITIONS = {
  click: {
    oscillator: "square",
    startHz: 900,
    endHz: 600,
    adsr: { attack: 0.002, decay: 0.02, sustain: 0.3, release: 0.02 },
    durationSeconds: 0.06,
    gain: 0.3,
  },
  "build-complete": {
    oscillator: "sine",
    startHz: 440,
    endHz: 880,
    adsr: { attack: 0.01, decay: 0.1, sustain: 0.7, release: 0.2 },
    durationSeconds: 0.6,
    gain: 0.5,
  },
  "structure-ready": {
    oscillator: "sine",
    startHz: 660,
    endHz: 990,
    adsr: { attack: 0.01, decay: 0.06, sustain: 0.6, release: 0.15 },
    durationSeconds: 0.4,
    gain: 0.45,
  },
  "unit-ready": {
    oscillator: "saw",
    startHz: 330,
    endHz: 495,
    adsr: { attack: 0.01, decay: 0.08, sustain: 0.5, release: 0.1 },
    durationSeconds: 0.3,
    gain: 0.35,
  },
  attack: {
    oscillator: "noise",
    adsr: { attack: 0.005, decay: 0.05, sustain: 0.4, release: 0.08 },
    durationSeconds: 0.2,
    gain: 0.5,
  },
  explosion: {
    oscillator: "noise",
    adsr: { attack: 0.005, decay: 0.2, sustain: 0.5, release: 0.4 },
    durationSeconds: 0.9,
    gain: 0.8,
  },
  "wyrm-warning": {
    oscillator: "saw",
    startHz: 90,
    endHz: 55,
    adsr: { attack: 0.1, decay: 0.2, sustain: 0.8, release: 0.3 },
    durationSeconds: 1.2,
    gain: 0.6,
  },
  "storm-warning": {
    oscillator: "square",
    startHz: 300,
    endHz: 500,
    adsr: { attack: 0.05, decay: 0.1, sustain: 0.6, release: 0.25 },
    durationSeconds: 1,
    gain: 0.4,
  },
} as const satisfies Record<string, CueDefinition>;

export type CueId = keyof typeof CUE_DEFINITIONS;

const NOISE_SEED = 0x2545f491;

function createNoise(seed: number): () => number {
  let state = seed;
  return () => {
    state ^= state << 13;
    state ^= state >>> 17;
    state ^= state << 5;
    return ((state >>> 0) / 0xffffffff) * 2 - 1;
  };
}

function sustainedLevel(adsr: Adsr, time: number): number {
  if (time < adsr.attack) return time / adsr.attack;
  const decayed = (time - adsr.attack) / adsr.decay;
  return decayed >= 1 ? adsr.sustain : 1 - decayed * (1 - adsr.sustain);
}

function envelopeAt(adsr: Adsr, duration: number, time: number): number {
  const releaseStart = duration - adsr.release;
  if (time < releaseStart) return sustainedLevel(adsr, time);
  const fade = (duration - time) / adsr.release;
  return sustainedLevel(adsr, releaseStart) * fade;
}

function waveAt(oscillator: TonalOscillator, phase: number): number {
  const cycle = phase - Math.floor(phase);
  switch (oscillator) {
    case "sine":
      return Math.sin(cycle * 2 * Math.PI);
    case "square":
      return cycle < 0.5 ? 1 : -1;
    case "saw":
      return cycle * 2 - 1;
  }
}

function sweptHz(cue: TonalCue, progress: number): number {
  return cue.startHz + (cue.endHz - cue.startHz) * progress;
}

function isCueId(id: string): id is CueId {
  return Object.hasOwn(CUE_DEFINITIONS, id);
}

export function renderCue(id: string, sampleRate: number): Float32Array<ArrayBuffer> {
  if (!isCueId(id)) throw new Error(`Unknown audio cue: ${id}`);
  const cue: CueDefinition = CUE_DEFINITIONS[id];
  const length = Math.round(cue.durationSeconds * sampleRate);
  const samples = new Float32Array(length);
  const noise = createNoise(NOISE_SEED);
  const lastIndex = Math.max(1, length - 1);
  let phase = 0;
  for (let i = 0; i < length; i++) {
    const progress = i / lastIndex;
    if (cue.oscillator !== "noise") phase += sweptHz(cue, progress) / sampleRate;
    const wave = cue.oscillator === "noise" ? noise() : waveAt(cue.oscillator, phase);
    const envelope = envelopeAt(cue.adsr, cue.durationSeconds, progress * cue.durationSeconds);
    samples[i] = wave * envelope * cue.gain;
  }
  return samples;
}

export function playCue(ctx: AudioContext, id: CueId): void {
  const samples = renderCue(id, ctx.sampleRate);
  const buffer = ctx.createBuffer(1, samples.length, ctx.sampleRate);
  buffer.copyToChannel(samples, 0);
  const source = ctx.createBufferSource();
  source.buffer = buffer;
  source.connect(ctx.destination);
  source.start();
}
