import { describe, expect, it } from "vitest";
import { CUE_DEFINITIONS, playCue, renderCue, type CueId } from "../../src/ui/audio";

const REQUIRED: CueId[] = [
  "click",
  "build-complete",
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
    expect(Math.abs(samples[samples.length - 1] ?? 1)).toBeLessThan(0.001);
  });

  it.each(REQUIRED)("is deterministic for %s", (id) => {
    expect(renderCue(id, SAMPLE_RATE)).toEqual(renderCue(id, SAMPLE_RATE));
  });

  it("throws for unknown ids", () => {
    expect(() => renderCue("nope", SAMPLE_RATE)).toThrow();
  });
});

describe("playCue", () => {
  it("builds a buffer from the rendered cue and starts it", () => {
    const copied: Float32Array[] = [];
    const started: number[] = [];
    const ctx = {
      sampleRate: SAMPLE_RATE,
      destination: {},
      createBuffer: () => ({
        copyToChannel: (data: Float32Array) => copied.push(data),
      }),
      createBufferSource: () => ({
        buffer: null as unknown,
        connect: () => undefined,
        start: () => started.push(1),
      }),
    };
    playCue(ctx as unknown as AudioContext, "click");
    expect(copied).toHaveLength(1);
    expect(copied[0]).toEqual(renderCue("click", SAMPLE_RATE));
    expect(started).toEqual([1]);
  });
});
