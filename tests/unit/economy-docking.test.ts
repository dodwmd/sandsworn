import { describe, expect, it } from "vitest";
import { POLL_TICKS } from "../../src/sim/harvestGiveUp";
import { HarvestState } from "../../src/sim/harvestState";
import { Order } from "../../src/sim/orderState";
import { fromInt, toInt } from "../../src/sim/fixed";
import {
  CAPACITY,
  HARVESTER_DEF,
  REFINERY_DEF,
  cargoOf,
  makeEconomySim,
  order,
  runTicks,
  spawnAt,
  stateOf,
} from "./helpers/economyFixture";

const approaches: [string, [number, number], [number, number]][] = [
  ["left", [2, 2], [9, 2]],
  ["right", [20, 2], [13, 2]],
  ["above", [10, 0], [10, 1]],
  ["below", [10, 12], [10, 4]],
];

describe("docking at the refinery footprint", () => {
  it.each(approaches)("starts unloading from the %s as soon as it touches", (_name, from, dock) => {
    const sim = makeEconomySim({ movement: false });
    spawnAt(sim, REFINERY_DEF, 0, [10, 2]);
    const harvester = spawnAt(sim, HARVESTER_DEF, 0, from);
    sim.world.store.cargo[harvester] = CAPACITY;
    order(sim, [harvester], 0, 0);
    sim.step();
    expect(stateOf(sim, harvester)).toBe(HarvestState.ToRefinery);
    sim.world.store.x[harvester] = fromInt(dock[0]);
    sim.world.store.y[harvester] = fromInt(dock[1]);
    sim.step();
    expect(stateOf(sim, harvester)).toBe(HarvestState.Unloading);
  });

  it.each([
    ["west", [8, 2]],
    ["east", [14, 2]],
    ["north", [10, 0]],
    ["south", [10, 5]],
  ] as const)("does not dock from one tile too far %s", (_name, far) => {
    const sim = makeEconomySim({ movement: false });
    spawnAt(sim, REFINERY_DEF, 0, [10, 2]);
    const harvester = spawnAt(sim, HARVESTER_DEF, 0, far);
    sim.world.store.cargo[harvester] = CAPACITY;
    order(sim, [harvester], 0, 0);
    runTicks(sim, 3);
    expect(stateOf(sim, harvester)).toBe(HarvestState.ToRefinery);
  });

  it("docks and stops moving even when the order still has steps left", () => {
    const sim = makeEconomySim({ movement: false });
    spawnAt(sim, REFINERY_DEF, 0, [10, 2]);
    const harvester = spawnAt(sim, HARVESTER_DEF, 0, [2, 2]);
    sim.world.store.cargo[harvester] = CAPACITY;
    order(sim, [harvester], 0, 0);
    sim.step();
    expect(sim.world.store.order[harvester]).toBe(Order.Move);
    sim.world.store.x[harvester] = fromInt(9);
    sim.step();
    expect(stateOf(sim, harvester)).toBe(HarvestState.Unloading);
    expect(sim.world.store.order[harvester]).toBe(Order.Idle);
  });

  it("really walks to the refinery and unloads", () => {
    const sim = makeEconomySim();
    spawnAt(sim, REFINERY_DEF, 0, [10, 2]);
    const harvester = spawnAt(sim, HARVESTER_DEF, 0, [2, 2]);
    sim.world.store.cargo[harvester] = CAPACITY;
    order(sim, [harvester], 6, 2);
    for (let i = 0; i < 40 && stateOf(sim, harvester) !== HarvestState.Unloading; i++) sim.step();
    expect(stateOf(sim, harvester)).toBe(HarvestState.Unloading);
    expect(toInt(sim.world.store.x[harvester])).toBe(9);
  });
});

describe("when movement gives up", () => {
  it("waits when the route to a reachable glint cell ended short", () => {
    const sim = makeEconomySim({ movement: false });
    sim.world.grid.setGlint(10, 10, 50);
    const harvester = spawnAt(sim, HARVESTER_DEF, 0, [2, 2]);
    order(sim, [harvester], 10, 10);
    sim.step();
    expect(stateOf(sim, harvester)).toBe(HarvestState.ToGlint);
    sim.world.store.order[harvester] = 0;
    sim.step();
    expect(stateOf(sim, harvester)).toBe(HarvestState.WaitingForCell);
  });

  it("re-picks another ring tile at once when the route to a dock tile ended short", () => {
    const sim = makeEconomySim({ movement: false });
    spawnAt(sim, REFINERY_DEF, 0, [10, 2]);
    const harvester = spawnAt(sim, HARVESTER_DEF, 0, [2, 2]);
    sim.world.store.cargo[harvester] = CAPACITY;
    order(sim, [harvester]);
    sim.step();
    const first = [sim.world.store.destX[harvester], sim.world.store.destY[harvester]];
    sim.world.store.order[harvester] = 0;
    sim.step();
    expect(stateOf(sim, harvester)).toBe(HarvestState.ToRefinery);
    expect([sim.world.store.destX[harvester], sim.world.store.destY[harvester]]).not.toEqual(first);
    expect(sim.world.store.retries[harvester]).toBe(1);
  });

  it("waits, keeping its cargo, once its dock retries are spent", () => {
    const sim = makeEconomySim({ movement: false });
    spawnAt(sim, REFINERY_DEF, 0, [10, 2]);
    const harvester = spawnAt(sim, HARVESTER_DEF, 0, [2, 2]);
    sim.world.store.cargo[harvester] = CAPACITY;
    order(sim, [harvester]);
    const tried = new Set<string>();
    for (let failure = 0; failure < 4; failure++) {
      sim.step();
      tried.add(`${sim.world.store.destX[harvester]},${sim.world.store.destY[harvester]}`);
      sim.world.store.order[harvester] = 0;
    }
    sim.step();
    expect(tried.size).toBe(4);
    expect(stateOf(sim, harvester)).toBe(HarvestState.Waiting);
    expect(sim.world.store.timer[harvester]).toBe(POLL_TICKS);
    expect(cargoOf(sim, harvester)).toBe(CAPACITY);
  });

  it("starts mining from a tile next to a cell it could not enter", () => {
    const sim = makeEconomySim({ movement: false });
    sim.world.grid.setGlint(6, 2, 50);
    const harvester = spawnAt(sim, HARVESTER_DEF, 0, [5, 3]);
    order(sim, [harvester]);
    runTicks(sim, 3);
    expect(stateOf(sim, harvester)).toBe(HarvestState.Mining);
    expect(cargoOf(sim, harvester)).toBeGreaterThan(0);
  });

  it("does not start mining from two tiles away", () => {
    const sim = makeEconomySim({ movement: false });
    sim.world.grid.setGlint(6, 2, 50);
    const harvester = spawnAt(sim, HARVESTER_DEF, 0, [4, 2]);
    order(sim, [harvester]);
    runTicks(sim, 3);
    expect(stateOf(sim, harvester)).toBe(HarvestState.ToGlint);
  });
});

describe("load sizing", () => {
  it("loads in rate-sized bites and trims the last one to capacity", () => {
    const sim = makeEconomySim({ harvest: { capacity: 20, rate: 8 }, movement: false });
    sim.world.grid.setGlint(6, 2, 500);
    const harvester = spawnAt(sim, HARVESTER_DEF, 0, [6, 2]);
    order(sim, [harvester]);
    runTicks(sim, 5);
    expect(cargoOf(sim, harvester)).toBe(20);
    expect(sim.world.grid.glint(6, 2)).toBe(480);
  });

  it("sends a harvester home the tick after it becomes full while mining", () => {
    const sim = makeEconomySim({ movement: false });
    spawnAt(sim, REFINERY_DEF, 0, [10, 2]);
    sim.world.grid.setGlint(6, 2, 500);
    const harvester = spawnAt(sim, HARVESTER_DEF, 0, [6, 2]);
    order(sim, [harvester]);
    runTicks(sim, 2);
    expect(stateOf(sim, harvester)).toBe(HarvestState.Mining);
    const before = sim.world.grid.glint(6, 2);
    sim.world.store.cargo[harvester] = CAPACITY;
    sim.step();
    expect(stateOf(sim, harvester)).toBe(HarvestState.ToRefinery);
    expect(sim.world.grid.glint(6, 2)).toBe(before);
  });
});
