import { describe, expect, it } from "vitest";
import { POLL_TICKS, YIELD_TICKS } from "../../src/sim/harvestGiveUp";
import { HarvestState } from "../../src/sim/harvestState";
import { Order } from "../../src/sim/orderState";
import type { Sim } from "../../src/sim/tick";
import { despawnEntity } from "../../src/sim/world";
import {
  CAPACITY,
  HARVESTER_DEF,
  TANK_DEF,
  REFINERY_DEF,
  makeEconomySim,
  order,
  runTicks,
  spawnAt,
  stateOf,
} from "./helpers/economyFixture";

function failOnce(sim: Sim, harvester: number): void {
  sim.step();
  sim.world.store.order[harvester] = Order.Idle;
  sim.step();
}

function waitingForCell(): { sim: Sim; harvester: number } {
  const sim = makeEconomySim({ movement: false });
  sim.world.grid.setGlint(6, 2, 100);
  spawnAt(sim, REFINERY_DEF, 0, [10, 2]);
  const harvester = spawnAt(sim, HARVESTER_DEF, 0, [2, 2]);
  order(sim, [harvester]);
  failOnce(sim, harvester);
  return { sim, harvester };
}

function waitingForDock(): { sim: Sim; harvester: number } {
  const sim = makeEconomySim({ movement: false });
  spawnAt(sim, REFINERY_DEF, 0, [10, 2]);
  const harvester = spawnAt(sim, HARVESTER_DEF, 0, [2, 2]);
  sim.world.store.cargo[harvester] = CAPACITY;
  order(sim, [harvester]);
  for (let failure = 0; failure < 4; failure++) failOnce(sim, harvester);
  return { sim, harvester };
}

describe("the poll interval", () => {
  it("a cell waiter looks again exactly when the interval has passed", () => {
    const { sim, harvester } = waitingForCell();
    runTicks(sim, POLL_TICKS - 1);
    expect(stateOf(sim, harvester)).toBe(HarvestState.WaitingForCell);
    sim.step();
    expect(stateOf(sim, harvester)).toBe(HarvestState.ToGlint);
  });

  it("a dock waiter looks again exactly when the interval has passed", () => {
    const { sim, harvester } = waitingForDock();
    expect(stateOf(sim, harvester)).toBe(HarvestState.Waiting);
    runTicks(sim, POLL_TICKS - 1);
    expect(stateOf(sim, harvester)).toBe(HarvestState.Waiting);
    sim.step();
    expect(stateOf(sim, harvester)).toBe(HarvestState.ToRefinery);
  });
});

describe("a poll keeps what the leg has already excluded", () => {
  it("a cell waiter that finds a new field keeps its failure count", () => {
    const { sim, harvester } = waitingForCell();
    sim.world.grid.setGlint(20, 2, 100);
    sim.world.store.timer[harvester] = 1;
    sim.step();
    expect(stateOf(sim, harvester)).toBe(HarvestState.ToGlint);
    expect([sim.world.store.destX[harvester], sim.world.store.destY[harvester]]).toEqual([20, 2]);
    expect(sim.world.store.retries[harvester]).toBe(1);
  });

  it("a dock waiter that finds another tile keeps its failure count", () => {
    const { sim, harvester } = waitingForDock();
    const spent = sim.world.store.retries[harvester];
    expect(spent).toBeGreaterThan(0);
    sim.world.store.timer[harvester] = 1;
    sim.step();
    expect(stateOf(sim, harvester)).toBe(HarvestState.ToRefinery);
    expect(sim.world.store.retries[harvester]).toBe(spent);
  });

  it("a cell waiter with nothing left starts the leg afresh", () => {
    const { sim, harvester } = waitingForCell();
    sim.world.store.timer[harvester] = 1;
    sim.step();
    expect(sim.world.store.retries[harvester]).toBe(0);
  });
});

describe("a poll with only excluded targets left starts the leg afresh", () => {
  it("a dock waiter tries its one free tile again", () => {
    const sim = makeEconomySim({ movement: false });
    spawnAt(sim, REFINERY_DEF, 0, [10, 2]);
    const ring: [number, number][] = [];
    for (let y = 1; y <= 4; y++) {
      for (let x = 9; x <= 13; x++) if (x < 10 || x > 12 || y < 2 || y > 3) ring.push([x, y]);
    }
    for (const tile of ring.slice(1)) spawnAt(sim, TANK_DEF, 0, tile);
    const harvester = spawnAt(sim, HARVESTER_DEF, 0, [2, 2]);
    sim.world.store.cargo[harvester] = CAPACITY;
    order(sim, [harvester]);
    failOnce(sim, harvester);
    expect(stateOf(sim, harvester)).toBe(HarvestState.Waiting);
    sim.world.store.timer[harvester] = 1;
    sim.step();
    expect(stateOf(sim, harvester)).toBe(HarvestState.ToRefinery);
    expect(sim.world.store.retries[harvester]).toBe(0);
  });
});

function pocketed(sim: Sim, [x, y]: readonly [number, number]): number[] {
  sim.world.grid.setGlint(x, y, 100);
  const tanks: number[] = [];
  for (let dy = -1; dy <= 1; dy++) {
    for (let dx = -1; dx <= 1; dx++) {
      if (dx !== 0 || dy !== 0) tanks.push(spawnAt(sim, TANK_DEF, 0, [x + dx, y + dy]));
    }
  }
  return tanks;
}

describe("a cell waiter searches from where it stands, not from its old target", () => {
  it("picks the field near itself when the poll finds two open fields", () => {
    const sim = makeEconomySim({ movement: false, size: 40 });
    const tanks = [...pocketed(sim, [30, 28]), ...pocketed(sim, [3, 3])];
    const harvester = spawnAt(sim, HARVESTER_DEF, 0, [28, 28]);
    order(sim, [harvester]);
    sim.step();
    expect(stateOf(sim, harvester)).toBe(HarvestState.WaitingForCell);
    expect([sim.world.store.destX[harvester], sim.world.store.destY[harvester]]).toEqual([0, 0]);
    for (const tank of tanks) despawnEntity(sim.world, tank);
    sim.world.store.timer[harvester] = 1;
    sim.step();
    expect([sim.world.store.destX[harvester], sim.world.store.destY[harvester]]).toEqual([30, 28]);
  });
});

describe("a harvester stuck behind a stalled blocker yields", () => {
  function travelling(state: number, cargo: number): { sim: Sim; harvester: number } {
    const sim = makeEconomySim({ movement: false });
    sim.world.grid.setGlint(20, 2, 100);
    spawnAt(sim, REFINERY_DEF, 0, [10, 2]);
    const harvester = spawnAt(sim, HARVESTER_DEF, 0, [2, 2]);
    sim.world.store.cargo[harvester] = cargo;
    order(sim, [harvester]);
    sim.step();
    expect(stateOf(sim, harvester)).toBe(state);
    return { sim, harvester };
  }

  it.each([
    [HarvestState.ToGlint, 0, HarvestState.WaitingForCell],
    [HarvestState.ToRefinery, CAPACITY, HarvestState.Waiting],
  ])("a mover in state %i parks once blocked for the yield interval", (state, cargo, waiting) => {
    const { sim, harvester } = travelling(state, cargo);
    sim.world.store.blockedTicks[harvester] = YIELD_TICKS - 1;
    sim.step();
    expect(stateOf(sim, harvester)).toBe(state);
    sim.world.store.blockedTicks[harvester] = YIELD_TICKS;
    sim.step();
    expect(stateOf(sim, harvester)).toBe(waiting);
    expect(sim.world.store.order[harvester]).toBe(Order.Idle);
  });

  it("goes again at the next poll", () => {
    const { sim, harvester } = travelling(HarvestState.ToGlint, 0);
    sim.world.store.blockedTicks[harvester] = YIELD_TICKS;
    sim.step();
    runTicks(sim, POLL_TICKS);
    expect(stateOf(sim, harvester)).toBe(HarvestState.ToGlint);
    expect(sim.world.store.order[harvester]).toBe(Order.Move);
  });
});
