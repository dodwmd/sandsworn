import { describe, expect, it } from "vitest";
import levelData from "../../src/data/levels/level-01.json";
import { STRUCTURE_QUEUE } from "../../src/sim/production-state";
import { playRestraint } from "./support/restraintGame";

const SEEDS = [1, 2, 3];
const { fallbackTick: FALLBACK, probe } = levelData.enemy.restraint;
const THINK_INTERVAL = 20;
const ENEMY = 1;
const PASSIVE_RUN_TICKS = FALLBACK + 5 * THINK_INTERVAL;
const EARLIEST_PROBE_TICK = 2400;
const FOUR_MINUTES_TICKS = 4800;
const AUTHORED_FIRST_WAVE_SIZE = 4;
/**
 * A passive player never makes contact, so the AI holds its first wave until the fallback and
 * banks what its saturated spare force and defences cannot absorb: about 1.5 to 2 supplies per
 * tick of income over the 12,000-tick wait, 15,325 at worst over seeds 1 to 6 of both houses with the shipped level's wyrms on (these runs), 18,255 at worst with wyrms off.
 */
const BANK_BOUND_WHILE_WAITING = 20_000;
const HOUSES = [
  ["meridian", "tessarine"],
  ["tessarine", "meridian"],
];

describe.each(HOUSES)(
  "level-01 enemy income with a passive %s player against %s",
  (...factions) => {
    describe.each(SEEDS)("seed %i", (seed) => {
      const run = playRestraint(factions, seed, { ticks: PASSIVE_RUN_TICKS });

      it("spends its income so the unspent bank stays under the waiting bound", () => {
        expect(run.peakBank).toBeLessThan(BANK_BOUND_WHILE_WAITING);
      });

      it("sends only its probe in the first minutes, never a wave", () => {
        expect(run.probeTick).toBeGreaterThanOrEqual(probe.tick);
        expect(run.probeTick).toBeLessThan(probe.tick + 5 * THINK_INTERVAL);
        expect(run.probeTick).toBeGreaterThanOrEqual(EARLIEST_PROBE_TICK);
        expect(run.waveTicks[0]).toBeGreaterThanOrEqual(FALLBACK);
      });

      it("launches the first wave at the fallback, with the authored size", () => {
        expect(run.waveTicks[0]).toBeLessThan(FALLBACK + 5 * THINK_INTERVAL);
        expect(run.waveSizes[0]).toBe(AUTHORED_FIRST_WAVE_SIZE);
      });

      it("does not defeat a passive player before the fallback", () => {
        expect(run.defeatTick ?? Infinity).toBeGreaterThan(FOUR_MINUTES_TICKS);
        expect(run.defeatTick ?? Infinity).toBeGreaterThanOrEqual(FALLBACK);
      });

      it("holds no paid-for structure that has nowhere to stand while it builds emplacements", () => {
        const stuck = run.sim.world.production.items.filter(
          (item) => item.player === ENEMY && item.producerId === STRUCTURE_QUEUE && item.ready,
        );
        expect(stuck).toEqual([]);
      });

      it("never makes contact with a passive player", () => {
        expect(run.contactTick).toBeUndefined();
      });
    });
  },
);
