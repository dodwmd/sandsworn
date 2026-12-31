import { describe, expect, it } from "vitest";
import { MOST_PROBES, retriesOnlyRightAfterALaunch } from "./support/probeLaunches";
import { playRestraint } from "./support/restraintGame";

const SEEDS = [1, 2, 3];
const PROBE_RUN_TICKS = 5200;
const NEAR_PLAYER_START = 20;
const HOUSES = [
  ["meridian", "tessarine"],
  ["tessarine", "meridian"],
];

describe.each(HOUSES)(
  "the level-01 probe with the wyrms off against a passive %s player (%s enemy)",
  (...houses) => {
    describe.each(SEEDS)("seed %i", (seed) => {
      const run = playRestraint(houses, seed, { ticks: PROBE_RUN_TICKS, wyrms: false });

      it("gets close to the player's start and is never resent after it left", () => {
        expect(run.probeClosest).toBeLessThanOrEqual(NEAR_PLAYER_START);
        expect(retriesOnlyRightAfterALaunch(run.probeLaunchTicks)).toBe(true);
        expect(run.probeLaunchTicks.length).toBeLessThanOrEqual(MOST_PROBES);
      });
    });
  },
);
