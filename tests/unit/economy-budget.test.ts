import { describe, expect, it } from "vitest";
import { PATIENCE_TICKS, POLL_TICKS } from "../../src/sim/harvestGiveUp";
import { HarvestState } from "../../src/sim/harvestState";
import { fromInt } from "../../src/sim/fixed";
import { Order } from "../../src/sim/orderState";
import type { Sim } from "../../src/sim/tick";
import { despawnEntity } from "../../src/sim/world";
import {
  CAPACITY,
  HARVESTER_DEF,
  REFINERY_DEF,
  harvestCommand,
  makeEconomySim,
  order,
  runTicks,
  spawnAt,
  stateOf,
  wallAround,
} from "./helpers/economyFixture";

describe("retargeting searches from the harvester, not from the failed cell", () => {
  it("picks the field nearest to the harvester", () => {
    const sim = makeEconomySim({ movement: false });
    sim.world.grid.setGlint(20, 20, 100);
    sim.world.grid.setGlint(3, 10, 100);
    sim.world.grid.setGlint(17, 22, 100);
    wallAround(sim, [20, 20]);
    const harvester = spawnAt(sim, HARVESTER_DEF, 0, [2, 2]);
    sim.submit(harvestCommand([harvester], 20, 20), 0);
    sim.step();
    sim.world.store.order[harvester] = Order.Idle;
    sim.step();
    expect([sim.world.store.destX[harvester], sim.world.store.destY[harvester]]).toEqual([3, 10]);
  });

  it("excludes diagonal neighbours of the failed cell", () => {
    const sim = makeEconomySim({ movement: false });
    sim.world.grid.setGlint(20, 20, 100);
    sim.world.grid.setGlint(21, 21, 100);
    sim.world.grid.setGlint(22, 22, 100);
    sim.world.grid.setGlint(3, 21, 100);
    wallAround(sim, [20, 20]);
    const harvester = spawnAt(sim, HARVESTER_DEF, 0, [20, 16]);
    sim.submit(harvestCommand([harvester], 20, 20), 0);
    sim.step();
    sim.world.store.order[harvester] = Order.Idle;
    sim.step();
    expect([sim.world.store.destX[harvester], sim.world.store.destY[harvester]]).toEqual([3, 21]);
  });
});

describe("the retry budget restarts at every new leg", () => {
  function started(cargo = 0, walled = false): { sim: Sim; harvester: number; refinery: number } {
    const sim = makeEconomySim({ movement: false });
    if (walled) wallAround(sim, [6, 2]);
    sim.world.grid.setGlint(6, 2, 100);
    sim.world.grid.setGlint(12, 12, 100);
    const refinery = spawnAt(sim, REFINERY_DEF, 0, [10, 2]);
    const harvester = spawnAt(sim, HARVESTER_DEF, 0, [2, 2]);
    sim.world.store.cargo[harvester] = cargo;
    order(sim, [harvester]);
    sim.step();
    return { sim, harvester, refinery };
  }

  it("counts one retry per walled-off target", () => {
    const { sim, harvester } = started(0, true);
    sim.world.store.order[harvester] = Order.Idle;
    sim.step();
    expect(sim.world.store.retries[harvester]).toBe(1);
    expect(stateOf(sim, harvester)).toBe(HarvestState.ToGlint);
  });

  it("restarts after the linked refinery is lost", () => {
    const { sim, harvester } = started(CAPACITY);
    const spare = spawnAt(sim, REFINERY_DEF, 0, [2, 14]);
    sim.world.store.retries[harvester] = 2;
    despawnEntity(sim.world, sim.world.store.targetId[harvester]);
    sim.step();
    expect(sim.world.store.targetId[harvester]).toBe(spare);
    expect(sim.world.store.retries[harvester]).toBe(0);
  });

  it("restarts after the mining position has to be corrected", () => {
    const { sim, harvester } = started();
    const { store } = sim.world;
    store.state[harvester] = HarvestState.Mining;
    store.x[harvester] = fromInt(14);
    store.retries[harvester] = 2;
    sim.step();
    expect(stateOf(sim, harvester)).toBe(HarvestState.ToGlint);
    expect(store.retries[harvester]).toBe(0);
  });

  it("restarts after the glint cell on the way is depleted", () => {
    const { sim, harvester } = started();
    sim.world.store.retries[harvester] = 2;
    sim.world.grid.setGlint(6, 2, 0);
    sim.step();
    expect([sim.world.store.destX[harvester], sim.world.store.destY[harvester]]).toEqual([12, 12]);
    expect(sim.world.store.retries[harvester]).toBe(0);
  });

  it("restarts after the glint cell being mined is depleted", () => {
    const { sim, harvester } = started();
    const { store } = sim.world;
    store.state[harvester] = HarvestState.Mining;
    store.x[harvester] = fromInt(6);
    store.y[harvester] = fromInt(2);
    store.retries[harvester] = 2;
    sim.world.grid.setGlint(6, 2, 0);
    sim.step();
    expect(store.retries[harvester]).toBe(0);
  });

  it("restarts when partial cargo goes home because no other field is left", () => {
    const { sim, harvester } = started(5, true);
    sim.world.grid.setGlint(12, 12, 0);
    sim.world.store.retries[harvester] = 2;
    sim.world.store.order[harvester] = Order.Idle;
    sim.step();
    expect(stateOf(sim, harvester)).toBe(HarvestState.ToRefinery);
    expect(sim.world.store.retries[harvester]).toBe(0);
  });

  it("restarts after unloading before the next glint leg", () => {
    const { sim, harvester, refinery } = started(CAPACITY);
    const { store } = sim.world;
    store.state[harvester] = HarvestState.Unloading;
    store.x[harvester] = fromInt(9);
    store.targetId[harvester] = refinery;
    store.refineryGen[harvester] = store.gen[refinery];
    store.cargo[harvester] = 0;
    store.retries[harvester] = 2;
    sim.step();
    expect(stateOf(sim, harvester)).toBe(HarvestState.ToGlint);
    expect(store.retries[harvester]).toBe(0);
  });

  it("goes idle with its cargo when the dock budget is spent and no patience is left", () => {
    const { sim, harvester } = started(CAPACITY);
    sim.world.store.timer[harvester] = 0;
    sim.world.store.retries[harvester] = 3;
    sim.world.store.order[harvester] = Order.Idle;
    sim.step();
    expect(stateOf(sim, harvester)).toBe(HarvestState.Idle);
  });

  it("waits when the dock budget is spent and patience is left", () => {
    const { sim, harvester } = started(CAPACITY);
    sim.world.store.retries[harvester] = 3;
    sim.world.store.order[harvester] = Order.Idle;
    sim.step();
    expect(stateOf(sim, harvester)).toBe(HarvestState.Waiting);
    expect(sim.world.store.retries[harvester]).toBe(0);
  });

  it("goes home with its cargo when the glint budget is spent", () => {
    const { sim, harvester } = started(5, true);
    sim.world.store.retries[harvester] = 3;
    sim.world.store.order[harvester] = Order.Idle;
    sim.step();
    expect(stateOf(sim, harvester)).toBe(HarvestState.ToRefinery);
    expect(sim.world.store.retries[harvester]).toBe(0);
  });

  it("idles when the glint budget is spent and it carries nothing", () => {
    const { sim, harvester } = started(0, true);
    sim.world.store.retries[harvester] = 3;
    sim.world.store.order[harvester] = Order.Idle;
    sim.step();
    expect(stateOf(sim, harvester)).toBe(HarvestState.Idle);
  });

  it("restarts on a fresh harvest command", () => {
    const { sim, harvester } = started();
    sim.world.store.retries[harvester] = 3;
    order(sim, [harvester]);
    sim.step();
    expect(sim.world.store.retries[harvester]).toBe(0);
  });

  it("restarts when a full harvester finishes mining and heads home", () => {
    const { sim, harvester } = started();
    const { store } = sim.world;
    store.state[harvester] = HarvestState.Mining;
    store.x[harvester] = fromInt(6);
    store.cargo[harvester] = CAPACITY - 1;
    store.retries[harvester] = 2;
    sim.step();
    expect(stateOf(sim, harvester)).toBe(HarvestState.ToRefinery);
    expect(store.retries[harvester]).toBe(0);
  });
});

describe("the patience timer", () => {
  it("is full when the trip home begins", () => {
    const sim = makeEconomySim({ movement: false });
    spawnAt(sim, REFINERY_DEF, 0, [10, 2]);
    const harvester = spawnAt(sim, HARVESTER_DEF, 0, [2, 2]);
    sim.world.store.cargo[harvester] = CAPACITY;
    order(sim, [harvester]);
    sim.step();
    expect(sim.world.store.timer[harvester]).toBe(PATIENCE_TICKS);
  });

  it("is not spent while the harvester travels", () => {
    const sim = makeEconomySim({ harvesterSpeed: 200 });
    spawnAt(sim, REFINERY_DEF, 0, [10, 2]);
    const harvester = spawnAt(sim, HARVESTER_DEF, 0, [2, 2]);
    sim.world.store.cargo[harvester] = CAPACITY;
    order(sim, [harvester]);
    runTicks(sim, 5);
    expect(sim.world.store.timer[harvester]).toBe(PATIENCE_TICKS);
  });
});

describe("a failed route to a reachable glint cell waits for a free approach", () => {
  function failedAtField(cargo = 0): { sim: Sim; harvester: number } {
    const sim = makeEconomySim({ movement: false });
    sim.world.grid.setGlint(6, 2, 100);
    spawnAt(sim, REFINERY_DEF, 0, [10, 2]);
    const harvester = spawnAt(sim, HARVESTER_DEF, 0, [2, 2]);
    sim.world.store.cargo[harvester] = cargo;
    order(sim, [harvester]);
    sim.step();
    sim.world.store.order[harvester] = Order.Idle;
    sim.step();
    return { sim, harvester };
  }

  it("stops and waits without spending a retry", () => {
    const { sim, harvester } = failedAtField();
    expect(stateOf(sim, harvester)).toBe(HarvestState.WaitingForCell);
    expect(sim.world.store.order[harvester]).toBe(Order.Idle);
    expect(sim.world.store.retries[harvester]).toBe(0);
  });

  it("tries the cell again at the next poll", () => {
    const { sim, harvester } = failedAtField();
    sim.world.store.timer[harvester] = POLL_TICKS + 1;
    sim.step();
    expect(stateOf(sim, harvester)).toBe(HarvestState.ToGlint);
    expect(sim.world.store.order[harvester]).toBe(Order.Move);
  });

  it("does not try again between polls", () => {
    const { sim, harvester } = failedAtField();
    sim.world.store.timer[harvester] = POLL_TICKS + 3;
    sim.step();
    expect(stateOf(sim, harvester)).toBe(HarvestState.WaitingForCell);
  });

  it("goes idle when its patience runs out without cargo", () => {
    const { sim, harvester } = failedAtField();
    sim.world.store.timer[harvester] = 1;
    sim.step();
    expect(stateOf(sim, harvester)).toBe(HarvestState.Idle);
  });

  it("takes its cargo home when its patience runs out", () => {
    const { sim, harvester } = failedAtField(5);
    sim.world.store.timer[harvester] = 1;
    sim.step();
    expect(stateOf(sim, harvester)).toBe(HarvestState.ToRefinery);
    expect(sim.world.store.timer[harvester]).toBe(PATIENCE_TICKS);
  });

  it("gives up at once when patience is already spent", () => {
    const sim = makeEconomySim({ movement: false });
    sim.world.grid.setGlint(6, 2, 100);
    const harvester = spawnAt(sim, HARVESTER_DEF, 0, [2, 2]);
    order(sim, [harvester]);
    sim.step();
    sim.world.store.timer[harvester] = 0;
    sim.world.store.order[harvester] = Order.Idle;
    sim.step();
    expect(stateOf(sim, harvester)).toBe(HarvestState.Idle);
  });
});
