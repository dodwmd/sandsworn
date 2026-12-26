import { describe, expect, it } from "vitest";
import { MAX_FRAME_SECONDS, createFrameClock, monotonicNow } from "../../src/render/frameClock";

function clockOver(times: number[]): () => number {
  return createFrameClock(() => times.shift() ?? 0);
}

describe("frame clock", () => {
  it("reports zero on the first frame", () => {
    expect(clockOver([5000])()).toBe(0);
  });

  it("reports elapsed seconds between frames", () => {
    const tick = clockOver([1000, 1016, 1048]);
    tick();
    expect(tick()).toBeCloseTo(0.016);
    expect(tick()).toBeCloseTo(0.032);
  });

  it("clamps a long pause to the maximum frame time", () => {
    const tick = clockOver([0, 60_000]);
    tick();
    expect(tick()).toBe(MAX_FRAME_SECONDS);
    expect(MAX_FRAME_SECONDS).toBeCloseTo(0.1);
  });

  it("never reports negative time", () => {
    const tick = clockOver([100, 50]);
    tick();
    expect(tick()).toBe(0);
  });

  it("measures from the previous frame, not from the first", () => {
    const tick = clockOver([0, 90, 180]);
    tick();
    tick();
    expect(tick()).toBeCloseTo(0.09);
  });

  it("the default source is monotonic wall time", () => {
    const first = monotonicNow();
    expect(monotonicNow()).toBeGreaterThanOrEqual(first);
  });
});
