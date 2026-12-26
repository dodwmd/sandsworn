import { describe, expect, it } from "vitest";
import { cumulativeSeconds, frameSteps, replayPositions } from "./support/feedReplay";
import { RECORDED_ARRIVAL_GAPS_MS } from "./support/recordedArrivals";

const TILES_PER_SNAPSHOT = 1;
const WARMUP_FRAMES = 12;

function nominalStep(snapshotSeconds: number, frameSeconds: number): number {
  return (TILES_PER_SNAPSHOT * frameSeconds) / snapshotSeconds;
}

function stepsOf(arrivals: number[], frameSeconds: number, offset: number): number[] {
  return frameSteps(
    replayPositions({ arrivalsSeconds: arrivals, frameSeconds, frameOffsetSeconds: offset }),
    WARMUP_FRAMES,
  );
}

const recorded = cumulativeSeconds(RECORDED_ARRIVAL_GAPS_MS);
const jittered = cumulativeSeconds(
  Array.from({ length: 120 }, (_, i) => [45, 50, 55, 50][i % 4] ?? 50),
);
const steady25 = cumulativeSeconds(Array.from({ length: 200 }, () => 25));

describe("snapshot feed under arrival jitter", () => {
  it.each([
    ["recorded 20 Hz data at 60 Hz", recorded, 1 / 60, 0.0031],
    ["recorded 20 Hz data at 60 Hz, other phase", recorded, 1 / 60, 0.0127],
    ["recorded 20 Hz data at 144 Hz", recorded, 1 / 144, 0.0017],
    ["45/50/55 ms arrivals at 60 Hz", jittered, 1 / 60, 0.0069],
    ["45/50/55 ms arrivals at 144 Hz", jittered, 1 / 144, 0.0041],
  ])("never freezes and stays near true speed: %s", (_name, arrivals, frame, offset) => {
    const steps = stepsOf(arrivals, frame, offset);
    const nominal = nominalStep(0.05, frame);
    expect(steps.length).toBeGreaterThan(100);
    expect(Math.min(...steps)).toBeGreaterThan(0.25 * nominal);
    expect(Math.max(...steps)).toBeLessThanOrEqual(1.6 * nominal);
  });

  it("shows no frozen frame at 2x speed with perfect 25 ms snapshots", () => {
    const steps = stepsOf(steady25, 1 / 60, 0.0031);
    const nominal = nominalStep(0.025, 1 / 60);
    expect(Math.min(...steps)).toBeGreaterThan(0.9 * nominal);
    expect(Math.max(...steps)).toBeLessThan(1.1 * nominal);
  });

  it("never moves backwards", () => {
    for (const offset of [0, 0.004, 0.011]) {
      expect(Math.min(...stepsOf(recorded, 1 / 60, offset))).toBeGreaterThanOrEqual(0);
    }
  });
});
