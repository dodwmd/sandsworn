import { describe, expect, it } from "vitest";
import { fromInt } from "../../src/sim/fixed";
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

describe("a unit that is being carried does not take part", () => {
  const CARRIER = 0;

  it("does not hold a dock tile", () => {
    const sim = makeEconomySim();
    spawnAt(sim, REFINERY_DEF, 0, [10, 4]);
    const carried = spawnAt(sim, HARVESTER_DEF, 0, [20, 20]);
    const { store } = sim.world;
    store.state[carried] = HarvestState.ToRefinery;
    store.destX[carried] = 9;
    store.destY[carried] = 3;
    store.carriedBy[carried] = CARRIER;
    const harvester = spawnAt(sim, HARVESTER_DEF, 0, [2, 2]);
    store.cargo[harvester] = CAPACITY;
    order(sim, [harvester], 0, 0);
    sim.step();
    expect([store.destX[harvester], store.destY[harvester]]).toEqual([9, 3]);
  });

  it("does not make a ring tile unavailable by hanging over it", () => {
    const sim = makeEconomySim();
    spawnAt(sim, REFINERY_DEF, 0, [10, 4]);
    const hanging = spawnAt(sim, TANK_DEF, 0, [9, 3]);
    sim.world.store.carriedBy[hanging] = CARRIER;
    const harvester = spawnAt(sim, HARVESTER_DEF, 0, [2, 2]);
    sim.world.store.cargo[harvester] = CAPACITY;
    order(sim, [harvester], 0, 0);
    sim.step();
    const { store } = sim.world;
    expect([store.destX[harvester], store.destY[harvester]]).toEqual([9, 3]);
  });

  it("is only marked as lifted, not advanced, by the economy", () => {
    const sim = makeEconomySim({ movement: false });
    spawnAt(sim, REFINERY_DEF, 0, [10, 2]);
    const harvester = spawnAt(sim, HARVESTER_DEF, 0, [2, 2]);
    const { store } = sim.world;
    store.cargo[harvester] = CAPACITY;
    order(sim, [harvester], 0, 0);
    sim.step();
    store.carriedBy[harvester] = CARRIER;
    store.x[harvester] = fromInt(9);
    store.y[harvester] = fromInt(2);
    sim.step();
    expect(store.state[harvester]).toBe(HarvestState.LiftedToRefinery);
    expect(store.cargo[harvester]).toBe(CAPACITY);
  });
});

describe("only a harvester heading home claims a dock", () => {
  it.each([HarvestState.ToGlint, HarvestState.Mining, HarvestState.Unloading])(
    "a harvester in state %i with a ring tile as destination does not hold it",
    (state) => {
      const sim = makeEconomySim();
      spawnAt(sim, REFINERY_DEF, 0, [10, 4]);
      const other = spawnAt(sim, HARVESTER_DEF, 0, [20, 20]);
      const { store } = sim.world;
      store.state[other] = state;
      store.destX[other] = 9;
      store.destY[other] = 3;
      const harvester = spawnAt(sim, HARVESTER_DEF, 0, [2, 2]);
      store.cargo[harvester] = CAPACITY;
      order(sim, [harvester], 0, 0);
      sim.step();
      expect([store.destX[harvester], store.destY[harvester]]).toEqual([9, 3]);
    },
  );
});
