import { describe, expect, it } from "vitest";
import { playPassive, PASSIVE_RUN_TICKS } from "./support/passiveGame";

const SEEDS = [1, 2, 3];
const BANK_BOUND = 12_000;
const FOUR_MINUTES_TICKS = 4800;
const EARLIEST_FIRST_ATTACK_TICK = 3600;
const AUTHORED_FIRST_WAVE_SIZE = 4;
const HOUSES = [
  ["meridian", "tessarine"],
  ["tessarine", "meridian"],
];

describe.each(HOUSES)(
  "level-01 enemy income with a passive %s player against %s",
  (...factions) => {
    describe.each(SEEDS)("seed %i", (seed) => {
      const run = playPassive(factions, seed, PASSIVE_RUN_TICKS);

      it("spends its income so the unspent bank stays bounded", () => {
        expect(run.peakBank).toBeLessThan(BANK_BOUND);
      });

      it("does not attack before the player has had time to build", () => {
        expect(run.waveTicks[0]).toBeGreaterThanOrEqual(EARLIEST_FIRST_ATTACK_TICK);
      });

      it("does not defeat a passive player in the first four minutes", () => {
        expect(run.defeatTick ?? Infinity).toBeGreaterThanOrEqual(FOUR_MINUTES_TICKS);
      });

      it("sends more than the authored first wave once income allows", () => {
        const sent = run.waveSizes.reduce((sum, size) => sum + size, 0);
        expect(sent).toBeGreaterThan(AUTHORED_FIRST_WAVE_SIZE);
      });
    });
  },
);
