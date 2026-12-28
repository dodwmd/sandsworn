import { describe, expect, it } from "vitest";
import { rawGameContent } from "../../src/data/content";
import { loadGameData } from "../../src/data/loader";
import { createDefLookup } from "../../src/sim/defs";
import { HarvestState } from "../../src/sim/harvestState";
import type { Sim } from "../../src/sim/tick";
import { createSimFromInit } from "../../src/worker/simFactory";

const defs = createDefLookup(loadGameData(rawGameContent));
const HARVESTER = defs.unit("harvester")?.index ?? -1;
const ENEMY = 1;
const SEEDS = [1, 2, 3];
const SETTLED_TICK = 1500;
const ECONOMY_TICKS = 2200;
const FLOOR_AFTER_SETTLING = 500;
const HOUSES = [
  ["meridian", "tessarine"],
  ["tessarine", "meridian"],
];

function newGame(factions: string[], seed: number): Sim {
  return createSimFromInit({ type: "init", level: "level-01", factions, seed });
}

function enemyHarvesterUnloading(sim: Sim): boolean {
  const { store } = sim.world;
  return [...store.alive()].some(
    (id) =>
      store.def[id] === HARVESTER &&
      store.owner[id] === ENEMY &&
      store.state[id] === HarvestState.Unloading,
  );
}

interface EconomyRun {
  delivered: boolean;
  lowestSupplies: number;
}

function runEconomy(factions: string[], seed: number): EconomyRun {
  const sim = newGame(factions, seed);
  const run = { delivered: false, lowestSupplies: Infinity };
  for (let tick = 0; tick < ECONOMY_TICKS; tick++) {
    sim.step();
    run.delivered ||= enemyHarvesterUnloading(sim);
    if (tick >= SETTLED_TICK) {
      run.lowestSupplies = Math.min(run.lowestSupplies, sim.world.players[ENEMY].supplies);
    }
  }
  return run;
}

describe.each(HOUSES)(
  "shipped level-01 with wyrms, %s player against a %s enemy",
  (...factions) => {
    describe.each(SEEDS)("seed %i", (seed) => {
      const run = runEconomy(factions, seed);

      it("has an enemy harvester deliver to its refinery", () => {
        expect(run.delivered).toBe(true);
      });

      it("keeps the enemy's supplies from draining away", () => {
        expect(run.lowestSupplies).toBeGreaterThan(FLOOR_AFTER_SETTLING);
      });
    });
  },
);
