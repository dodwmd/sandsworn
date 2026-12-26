import { describe, expect, it } from "vitest";
import { resolveWaveGraceTicks } from "../../src/ai/waveGrace";
import { DEFAULT_WAVE_GRACE_TICKS } from "../../src/ai/types";

describe("resolveWaveGraceTicks", () => {
  it("uses the level value when present", () => {
    expect(resolveWaveGraceTicks({ waveGraceTicks: 240 })).toBe(240);
  });

  it("keeps an explicit zero", () => {
    expect(resolveWaveGraceTicks({ waveGraceTicks: 0 })).toBe(0);
  });

  it("falls back to the default when absent", () => {
    expect(resolveWaveGraceTicks({})).toBe(DEFAULT_WAVE_GRACE_TICKS);
  });
});
