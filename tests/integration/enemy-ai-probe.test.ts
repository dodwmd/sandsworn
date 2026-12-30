import { describe, expect, it } from "vitest";
import { playRestraint } from "./support/restraintGame";

const SEEDS = [1, 2, 3, 4, 5, 6];
const PROBE_RUN_TICKS = 5200;
const NEAR_PLAYER_START = 20;
const HOUSES = [
  ["meridian", "tessarine"],
  ["tessarine", "meridian"],
];

describe.each(HOUSES)("the level-01 probe against a passive %s player (%s enemy)", (...houses) => {
  describe.each(SEEDS)("seed %i", (seed) => {
    const run = playRestraint(houses, seed, { ticks: PROBE_RUN_TICKS });

    it("really leaves home and gets close to the player's start", () => {
      expect(run.probeClosest).toBeLessThanOrEqual(NEAR_PLAYER_START);
    });
  });
});
