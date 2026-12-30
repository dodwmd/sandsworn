import { describe, expect, it } from "vitest";
import {
  playRestraint,
  sendEveryFighter,
  sendOneScout,
  type PlayerScript,
  type RestraintRun,
} from "./support/restraintGame";

const THINK_INTERVAL = 20;
const RUN_TICKS = 8500;
const AUTHORED_FIRST_WAVE_TICK = 6000;
const AUTHORED_FIRST_WAVE_SIZE = 4;
const POST_CONTACT_BANK_BOUND = 12_000;

const RUSH: PlayerScript[] = [{ tick: 1500, act: sendEveryFighter }];
const COMPETENT: PlayerScript[] = [
  { tick: 4800, act: sendOneScout },
  { tick: 9600, act: sendEveryFighter },
];

/** Wave launches of main (before the restraint block existed) against the same rush, keyed by the player house, no wyrms. */
const MAIN_RUSH = {
  meridian: { ticks: [6001, 6421, 7061], sizes: [4, 10, 10] },
  tessarine: { ticks: [6001, 6541, 7821], sizes: [4, 10, 10] },
};
const HOUSES = [
  ["meridian", "tessarine"],
  ["tessarine", "meridian"],
] as const;

function play(factions: readonly string[], scripts: PlayerScript[]): RestraintRun {
  return playRestraint(factions, 1, { ticks: RUN_TICKS, scripts, wyrms: false });
}

describe.each(HOUSES)("level-01 enemy against an aggressive %s player (%s enemy)", (...houses) => {
  const run = play(houses, RUSH);
  const main = MAIN_RUSH[houses[0]];

  it("is touched long before the probe would have left", () => {
    expect(run.contactTick).toBeGreaterThan(1500);
    expect(run.contactTick).toBeLessThan(3000);
  });

  it("sends no probe once contact came first", () => {
    expect(run.probeTick).toBeUndefined();
  });

  it("launches the same waves as main at the same ticks", () => {
    expect(run.waveTicks.slice(0, main.ticks.length)).toEqual(main.ticks);
    expect(run.waveSizes.slice(0, main.sizes.length)).toEqual(main.sizes);
  });

  it("keeps the unspent bank under the old bound", () => {
    expect(run.peakBank).toBeLessThan(POST_CONTACT_BANK_BOUND);
  });
});

describe.each(HOUSES)("level-01 enemy against a competent %s player (%s enemy)", (...houses) => {
  const run = play(houses, COMPETENT);

  it("probes first, then meets the scout", () => {
    expect(run.probeTick).toBeLessThan(3100);
    expect(run.contactTick).toBeGreaterThan(5000);
    expect(run.contactTick).toBeLessThan(AUTHORED_FIRST_WAVE_TICK + 500);
  });

  it("launches its authored first wave within one think of contact", () => {
    const first = run.firstWaveTick ?? Infinity;
    expect(first).toBeGreaterThanOrEqual(Math.max(AUTHORED_FIRST_WAVE_TICK, run.contactTick ?? 0));
    expect(first - (run.contactTick ?? 0)).toBeLessThanOrEqual(THINK_INTERVAL * 2);
    expect(run.waveSizes[0]).toBe(AUTHORED_FIRST_WAVE_SIZE);
  });

  it("keeps the unspent bank under the old bound", () => {
    expect(run.peakBank).toBeLessThan(POST_CONTACT_BANK_BOUND);
  });
});
