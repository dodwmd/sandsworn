import { describe, expect, it } from "vitest";
import { CUE_DEFINITIONS, playCue, renderCue, type CueId } from "../../src/ui/audio";

interface Golden {
  id: CueId;
  sampleRate: number;
  points: [number, number][];
  absoluteSum: number;
  sum: number;
}

const GOLDEN: Golden[] = [
  {
    id: "click",
    sampleRate: 8000,
    points: [
      [1, 0.01879],
      [7, -0.13152],
      [40, -0.26839],
      [100, -0.18948],
      [200, 0.09],
      [478, -0.00056],
    ],
    absoluteSum: 53.6478,
    sum: 0.8616,
  },
  {
    id: "build-complete",
    sampleRate: 8000,
    points: [
      [1, 0.00399],
      [7, 0.01603],
      [40, 0.24903],
      [100, -0.32318],
      [200, 0.46576],
      [4798, -0.00014],
    ],
    absoluteSum: 924.2541,
    sum: -0.0147,
  },
  {
    id: "unit-ready",
    sampleRate: 8000,
    points: [
      [1, -0.00365],
      [7, -0.0104],
      [40, 0.06943],
      [100, -0.20005],
      [200, -0.0228],
      [2398, 0.00008],
    ],
    absoluteSum: 202.8475,
    sum: 2.0902,
  },
  {
    id: "wyrm-warning",
    sampleRate: 8000,
    points: [
      [1, -0.00072],
      [7, -0.00431],
      [40, -0.00235],
      [100, -0.05491],
      [200, -0.07438],
      [9598, 0.0002],
    ],
    absoluteSum: 1991.7427,
    sum: -1.5291,
  },
  {
    id: "explosion",
    sampleRate: 8000,
    points: [
      [1, 0.00181],
      [7, -0.11983],
      [40, 0.57688],
      [100, 0.75088],
      [200, 0.62607],
      [7198, 0.00008],
    ],
    absoluteSum: 1290.8834,
    sum: 5.4155,
  },
];

const REQUIRED: CueId[] = [
  "click",
  "build-complete",
  "structure-ready",
  "unit-ready",
  "attack",
  "explosion",
  "wyrm-warning",
  "storm-warning",
];
const SAMPLE_RATE = 8000;

describe("cue definitions", () => {
  it.each(REQUIRED)("defines %s", (id) => {
    const cue = CUE_DEFINITIONS[id];
    expect(cue.durationSeconds).toBeGreaterThan(0);
    expect(cue.gain).toBeGreaterThan(0);
    expect(["sine", "square", "saw", "noise"]).toContain(cue.oscillator);
  });
});

describe("renderCue", () => {
  it.each(REQUIRED)("renders %s as valid audible samples", (id) => {
    const samples = renderCue(id, SAMPLE_RATE);
    expect(samples).toHaveLength(Math.round(CUE_DEFINITIONS[id].durationSeconds * SAMPLE_RATE));
    expect(samples.every((s) => Number.isFinite(s) && s >= -1 && s <= 1)).toBe(true);
    expect(samples.some((s) => Math.abs(s) > 0.01)).toBe(true);
  });

  it.each(REQUIRED)("ends %s at zero", (id) => {
    const samples = renderCue(id, SAMPLE_RATE);
    expect(Math.abs(samples.at(-1) ?? 1)).toBe(0);
  });

  it.each(REQUIRED)("is deterministic for %s", (id) => {
    expect(renderCue(id, SAMPLE_RATE)).toEqual(renderCue(id, SAMPLE_RATE));
  });

  it.each(GOLDEN)(
    "matches golden samples for $id",
    ({ id, sampleRate, points, absoluteSum, sum }) => {
      const samples = renderCue(id, sampleRate);
      for (const [index, value] of points) expect(samples[index]).toBeCloseTo(value, 4);
      expect(samples.reduce((total, s) => total + Math.abs(s), 0)).toBeCloseTo(absoluteSum, 2);
      expect(samples.reduce((total, s) => total + s, 0)).toBeCloseTo(sum, 2);
    },
  );

  it("throws for unknown ids", () => {
    expect(() => renderCue("nope", SAMPLE_RATE)).toThrow("Unknown audio cue");
  });
});

describe("noise cues", () => {
  function noiseDraws(id: CueId, sampleRate: number): number[] {
    const cue = CUE_DEFINITIONS[id];
    const samples = renderCue(id, sampleRate);
    const lastIndex = samples.length - 1;
    return [1, 2, 3, 4, 5].map((i) => {
      const envelope = ((i / lastIndex) * cue.durationSeconds) / cue.adsr.attack;
      return (samples[i] ?? 0) / (envelope * cue.gain);
    });
  }

  it.each(["attack", "explosion"] as const)("%s noise does not depend on sample rate", (id) => {
    const low = noiseDraws(id, 8000);
    const high = noiseDraws(id, 16000);
    for (const [i, draw] of low.entries()) expect(draw).toBeCloseTo(high[i] ?? NaN, 3);
  });
});

describe("tonal cue shape", () => {
  function crossings(samples: Float32Array, from: number, to: number): number {
    let count = 0;
    for (let i = from + 1; i < to; i++) {
      if (Math.sign(samples[i] ?? 0) * Math.sign(samples[i - 1] ?? 0) < 0) count++;
    }
    return count;
  }

  function peak(samples: Float32Array, fromSeconds: number, toSeconds: number): number {
    const window = samples.slice(
      Math.round(fromSeconds * SAMPLE_RATE),
      Math.round(toSeconds * SAMPLE_RATE),
    );
    return window.reduce((max, s) => Math.max(max, Math.abs(s)), 0);
  }

  const build = CUE_DEFINITIONS["build-complete"];
  const samples = renderCue("build-complete", SAMPLE_RATE);
  const quarter = Math.floor(samples.length / 4);

  it("sweeps upward from start to end frequency", () => {
    const first = crossings(samples, 0, quarter);
    const last = crossings(samples, samples.length - quarter, samples.length);
    expect(last / first).toBeGreaterThan(1.5);
    expect(last / first).toBeLessThan(1.85);
  });

  it("rises linearly through the attack", () => {
    expect(peak(samples, 0, build.adsr.attack / 2)).toBeLessThan(0.6 * build.gain);
    expect(peak(samples, 0, build.adsr.attack + 0.002)).toBeGreaterThan(0.9 * build.gain);
    expect(peak(samples, 0, build.durationSeconds)).toBeLessThanOrEqual(build.gain);
  });

  it("holds the sustain level after decay", () => {
    const level = build.adsr.sustain * build.gain;
    expect(peak(samples, 0.3, 0.4)).toBeGreaterThan(0.93 * level);
    expect(peak(samples, 0.3, 0.4)).toBeLessThan(1.02 * level);
  });

  it("releases linearly", () => {
    const midRelease = build.durationSeconds - build.adsr.release / 2;
    const level = build.adsr.sustain * build.gain * 0.5;
    expect(peak(samples, midRelease - 0.005, midRelease)).toBeGreaterThan(0.85 * level);
    expect(peak(samples, midRelease - 0.005, midRelease)).toBeLessThan(1.1 * level);
  });
});

describe("cue envelope data", () => {
  it.each(REQUIRED)("%s fits its envelope inside its duration", (id) => {
    const { adsr, durationSeconds } = CUE_DEFINITIONS[id];
    expect(adsr.attack + adsr.decay + adsr.release).toBeLessThanOrEqual(durationSeconds);
  });
});

describe("playCue", () => {
  it("builds a buffer from the rendered cue, connects and starts it", () => {
    const createBufferArgs: unknown[][] = [];
    const copied: [Float32Array, number][] = [];
    const connected: unknown[] = [];
    const started: number[] = [];
    const buffer = {
      copyToChannel: (data: Float32Array, channel: number) => copied.push([data, channel]),
    };
    const destination = {};
    const source = {
      buffer: null as unknown,
      connect: (target: unknown) => connected.push(target),
      start: () => started.push(1),
    };
    const ctx = {
      sampleRate: SAMPLE_RATE,
      destination,
      createBuffer: (...args: unknown[]) => {
        createBufferArgs.push(args);
        return buffer;
      },
      createBufferSource: () => source,
    };
    playCue(ctx as unknown as AudioContext, "click");
    const samples = renderCue("click", SAMPLE_RATE);
    expect(createBufferArgs).toEqual([[1, samples.length, SAMPLE_RATE]]);
    expect(copied).toEqual([[samples, 0]]);
    expect(source.buffer).toBe(buffer);
    expect(connected).toEqual([destination]);
    expect(connected[0]).toBe(destination);
    expect(started).toEqual([1]);
  });
});
