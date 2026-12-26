import { describe, expect, it } from "vitest";
import { ArrivalClock, MAX_ARRIVAL_INTERVAL_SECONDS } from "../../src/game/arrivalClock";

function alphaAt(arrivals: readonly number[], now: number): number {
  const clock = new ArrivalClock();
  for (const time of arrivals) clock.arrive(time);
  return clock.alpha(now);
}

const cap = MAX_ARRIVAL_INTERVAL_SECONDS;

const cases: readonly (readonly [string, readonly number[], number, number])[] = [
  ["nothing has arrived", [], 0.1, 1],
  ["a single arrival at the same time", [5], 5, 1],
  ["a single arrival and later time", [5], 5.3, 1],
  ["halfway through the observed interval", [1, 1.1], 1.05, 0.5],
  ["the instant of an arrival", [1, 1.1], 1.1, 0],
  ["time beyond the interval", [1, 1.1], 1.4, 1],
  ["a burst of two arrivals at one timestamp", [1, 1.1, 1.1], 1.15, 0.5],
  ["a burst of three arrivals at one timestamp", [1, 1.1, 1.1, 1.1], 1.15, 0.5],
  ["a burst before any interval existed", [5, 5], 5.05, 1],
  ["idle time before the first arrival", [5, 5.1], 5.05, 0.5],
  ["a shrinking interval", [0, 0.2, 0.25], 0.275, 0.5],
  ["a growing interval", [0, 0.05, 0.15], 0.2, 0.5],
  ["a gap of exactly the cap", [0, cap], cap * 1.5, 0.5],
  ["a gap just under the cap", [0, 0.15], 0.225, 0.5],
  ["a gap beyond the cap", [0, 2 * cap], 2 * cap + cap / 2, 0.5],
  ["a thirty second pause", [0, 0.1, 30.1], 30.1 + cap / 2, 0.5],
  ["a non-finite arrival", [0, 0.1, Number.NaN], 0.15, 0.5],
  ["an infinite arrival", [0, 0.1, Number.POSITIVE_INFINITY], 0.15, 0.5],
  ["an arrival earlier than the last", [0, 0.1, 0.05], 0.15, 0.5],
  ["a non-finite query time", [0, 0.1], Number.NaN, 0],
  ["an infinite query time", [0, 0.1], Number.POSITIVE_INFINITY, 0],
  ["a query time before the last arrival", [0, 0.1], 0.05, 0],
  ["an interval measured from real arrival times, not frames", [10, 10.045, 10.095], 10.1, 0.1],
];

describe("ArrivalClock", () => {
  it.each(cases)("alpha with %s", (_name, arrivals, now, expected) => {
    expect(alphaAt(arrivals, now)).toBeCloseTo(expected, 9);
  });

  it("keeps the cap a small multiple of the sim step", () => {
    expect(cap).toBeGreaterThanOrEqual(0.05);
    expect(cap).toBeLessThanOrEqual(0.25);
  });

  it("always yields a finite alpha within 0 and 1", () => {
    for (const [, arrivals, now] of cases) {
      const alpha = alphaAt(arrivals, now);
      expect(Number.isFinite(alpha)).toBe(true);
      expect(alpha).toBeGreaterThanOrEqual(0);
      expect(alpha).toBeLessThanOrEqual(1);
    }
  });
});
