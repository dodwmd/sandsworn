import { describe, expect, it } from "vitest";
import { HarvestState } from "../../src/sim/harvestState";
import {
  CAPACITY,
  HARVESTER_DEF,
  REFINERY_DEF,
  TANK_DEF,
  makeEconomySim,
  order,
  spawnAt,
} from "./helpers/economyFixture";

describe("dock claims come from harvesters only", () => {
  it("ignores a non-harvester whose state column equals the ToRefinery value", () => {
    const sim = makeEconomySim();
    spawnAt(sim, REFINERY_DEF, 0, [10, 4]);
    const wyrm = spawnAt(sim, TANK_DEF, 0, [20, 20]);
    sim.world.store.state[wyrm] = HarvestState.ToRefinery;
    sim.world.store.destX[wyrm] = 9;
    sim.world.store.destY[wyrm] = 3;
    const harvester = spawnAt(sim, HARVESTER_DEF, 0, [2, 2]);
    sim.world.store.cargo[harvester] = CAPACITY;
    order(sim, [harvester], 0, 0);
    sim.step();
    expect([sim.world.store.destX[harvester], sim.world.store.destY[harvester]]).toEqual([9, 3]);
  });
});

describe("ring tiles on a grid taller than wide", () => {
  it("does not mistake a distant tile for a held ring tile", () => {
    const sim = makeEconomySim({ size: 12, height: 24 });
    spawnAt(sim, REFINERY_DEF, 0, [5, 14]);
    spawnAt(sim, TANK_DEF, 0, [7, 4]);
    const harvester = spawnAt(sim, HARVESTER_DEF, 0, [6, 23]);
    sim.world.store.cargo[harvester] = CAPACITY;
    order(sim, [harvester], 0, 0);
    sim.step();
    expect([sim.world.store.destX[harvester], sim.world.store.destY[harvester]]).toEqual([6, 16]);
  });
});
