import { describe, expect, it } from "vitest";
import { playRestraint } from "./support/restraintGame";

const SEEDS = [1, 2, 3];
const PROBE_RUN_TICKS = 5200;
const NEAR_PLAYER_START = 20;
const STALL_RETRY_WINDOW = 40;
const MOST_PROBES = 3;
const HOUSES = [
  ["meridian", "tessarine"],
  ["tessarine", "meridian"],
];

function retriesOnlyRightAfterALaunch(ticks: readonly number[]): boolean {
  return ticks.every((tick, i) => i === 0 || tick - ticks[i - 1] <= STALL_RETRY_WINDOW);
}

describe.each(HOUSES)("the level-01 probe against a passive %s player (%s enemy)", (...houses) => {
  describe.each(SEEDS)("seed %i, wyrms on", (seed) => {
    const run = playRestraint(houses, seed, { ticks: PROBE_RUN_TICKS });

    it("sends one probe, resent only when it stalled at home right after leaving", () => {
      expect(run.probeLaunchTicks.length).toBeGreaterThanOrEqual(1);
      expect(run.probeLaunchTicks.length).toBeLessThanOrEqual(MOST_PROBES);
      expect(retriesOnlyRightAfterALaunch(run.probeLaunchTicks)).toBe(true);
    });
  });

  describe.each(SEEDS)("seed %i, wyrms off", (seed) => {
    const run = playRestraint(houses, seed, { ticks: PROBE_RUN_TICKS, wyrms: false });

    it("gets close to the player's start and is never resent after it left", () => {
      expect(run.probeClosest).toBeLessThanOrEqual(NEAR_PLAYER_START);
      expect(retriesOnlyRightAfterALaunch(run.probeLaunchTicks)).toBe(true);
      expect(run.probeLaunchTicks.length).toBeLessThanOrEqual(MOST_PROBES);
    });
  });
});
