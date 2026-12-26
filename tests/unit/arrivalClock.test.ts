import { describe, expect, it } from "vitest";
import { ArrivalClock, MAX_ARRIVAL_INTERVAL_SECONDS } from "../../src/game/arrivalClock";

const ARRIVE = "arrive";
type Event = typeof ARRIVE | number;

function alphaAfter(events: readonly Event[]): number {
  const clock = new ArrivalClock();
  for (const event of events) {
    if (event === ARRIVE) clock.arrive();
    else clock.advance(event);
  }
  return clock.alpha();
}

const cap = MAX_ARRIVAL_INTERVAL_SECONDS;

const cases: readonly (readonly [string, readonly Event[], number])[] = [
  ["nothing has arrived", [0.1], 1],
  ["a single arrival with no time passed", [ARRIVE], 1],
  ["a single arrival and a zero delta", [ARRIVE, 0], 1],
  ["a single arrival and later frames", [ARRIVE, 0.1, 0.1], 1],
  ["halfway through the observed interval", [ARRIVE, 0.1, ARRIVE, 0.05], 0.5],
  ["a zero delta right after an arrival", [ARRIVE, 0.1, ARRIVE, 0], 0],
  ["time beyond the interval", [ARRIVE, 0.1, ARRIVE, 0.3], 1],
  ["a burst of two arrivals in one frame", [ARRIVE, 0.1, ARRIVE, 0.1, ARRIVE, ARRIVE, 0.05], 0.5],
  ["a burst before any frame ran", [ARRIVE, ARRIVE], 1],
  ["a burst at start-up after idle frames", [0.3, ARRIVE, ARRIVE, 0.05], 1],
  ["idle frames before the first arrival", [0.3, ARRIVE, 0.1, ARRIVE, 0.05], 0.5],
  ["a shrinking interval", [ARRIVE, 0.2, ARRIVE, 0.05, ARRIVE, 0.025], 0.5],
  ["a growing interval", [ARRIVE, 0.05, ARRIVE, 0.1, ARRIVE, 0.05], 0.5],
  ["a gap of exactly the cap", [ARRIVE, cap, ARRIVE, cap / 2], 0.5],
  ["a gap just under the cap", [ARRIVE, 0.15, ARRIVE, 0.075], 0.5],
  ["a gap beyond the cap", [ARRIVE, 2 * cap, ARRIVE, cap / 2], 0.5],
  ["a thirty second pause", [ARRIVE, 0.1, ARRIVE, 30, ARRIVE, 0.1], 0.5],
  ["a non-finite delta", [ARRIVE, 0.1, ARRIVE, Number.NaN, 0.05], 0.5],
  ["an infinite delta", [ARRIVE, 0.1, ARRIVE, Number.POSITIVE_INFINITY, 0.05], 0.5],
  ["a negative delta", [ARRIVE, 0.1, ARRIVE, -1, 0.05], 0.5],
];

describe("ArrivalClock", () => {
  it.each(cases)("alpha with %s", (_name, events, expected) => {
    expect(alphaAfter(events)).toBeCloseTo(expected, 9);
  });

  it("keeps the cap a small multiple of the sim step", () => {
    expect(cap).toBeGreaterThanOrEqual(0.05);
    expect(cap).toBeLessThanOrEqual(0.25);
  });

  it("always yields a finite alpha within 0 and 1", () => {
    for (const [, events] of cases) {
      const alpha = alphaAfter(events);
      expect(Number.isFinite(alpha)).toBe(true);
      expect(alpha).toBeGreaterThanOrEqual(0);
      expect(alpha).toBeLessThanOrEqual(1);
    }
  });
});
