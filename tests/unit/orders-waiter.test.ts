import { describe, expect, it } from "vitest";
import { HarvestState } from "../../src/sim/harvestState";
import { ONE } from "../../src/sim/fixed";
import { Order } from "../../src/sim/orderState";
import { makeSim, order, tile, unit } from "./support/orderFixture";
import type { Sim } from "../../src/sim/tick";

function corridor(sim: Sim): void {
  for (let x = 0; x < 10; x++) {
    const above = unit(sim, x, 4);
    const below = unit(sim, x, 6);
    order(sim, { type: "holdPosition", unitIds: [above, below] });
  }
}

function waiterIn(sim: Sim, x: number, state: number): number {
  const waiter = unit(sim, x, 5);
  sim.world.store.state[waiter] = state;
  return waiter;
}

describe("a waiting unit is passed, never a wall", () => {
  it.each([HarvestState.Waiting, HarvestState.WaitingForCell])(
    "a unit walks through a one-tile corridor past a waiter in state %i and the waiter is left idle",
    (state) => {
      const sim = makeSim(undefined, 10);
      corridor(sim);
      const waiter = waiterIn(sim, 4, state);
      const walker = unit(sim, 1, 5);
      order(sim, { type: "move", unitIds: [walker], x: 8, y: 5 });
      for (let tick = 0; tick < 40; tick++) sim.step();
      expect(tile(sim, walker)).toEqual([8, 5]);
      expect(tile(sim, waiter)[1]).toBe(5);
      expect(sim.world.store.order[waiter]).toBe(Order.Idle);
      expect(sim.world.store.state[waiter]).toBe(state);
    },
  );

  it("still treats an idle unit that is not waiting as a wall", () => {
    const sim = makeSim(undefined, 10);
    corridor(sim);
    const blocker = unit(sim, 4, 5);
    const walker = unit(sim, 1, 5);
    order(sim, { type: "move", unitIds: [walker], x: 8, y: 5 });
    for (let tick = 0; tick < 40; tick++) sim.step();
    expect(tile(sim, blocker)).toEqual([4, 5]);
    expect(tile(sim, walker)[0]).toBeLessThan(4);
  });

  it("moves a waiter at most one tile in a tick however many units pass it", () => {
    const sim = makeSim(ONE / 2, 10);
    corridor(sim);
    const waiter = waiterIn(sim, 4, HarvestState.Waiting);
    const walkers = [1, 2, 3].map((x) => unit(sim, x, 5));
    order(sim, { type: "move", unitIds: walkers, x: 8, y: 5 });
    const { store } = sim.world;
    let longest = 0;
    for (let tick = 0; tick < 80; tick++) {
      const before = store.x[waiter];
      sim.step();
      longest = Math.max(longest, Math.abs(store.x[waiter] - before));
    }
    expect(longest).toBeLessThanOrEqual(ONE);
    expect(walkers.every((id) => tile(sim, id)[0] > 4)).toBe(true);
    expect(tile(sim, waiter)[0]).toBeLessThan(4);
  });
});
