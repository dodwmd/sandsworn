import { describe, expect, it } from "vitest";
import { Order } from "../../src/sim/orderState";
import { assertNoSharedTiles, makeSim, order, tile, unit } from "./support/orderFixture";
import type { Sim } from "../../src/sim/tick";

function heldRow(sim: Sim, row: number, from: number, to: number): void {
  for (let x = from; x <= to; x++) {
    const wall = unit(sim, x, row);
    order(sim, { type: "holdPosition", unitIds: [wall] });
  }
}

function sendAlong(sim: Sim, id: number, steps: { x: number; y: number }[]): void {
  const end = steps[steps.length - 1];
  const { store, paths } = sim.world;
  store.order[id] = Order.Move;
  store.destX[id] = end.x;
  store.destY[id] = end.y;
  paths.assign(id, steps);
}

describe("deadlock breaking", () => {
  it("lets two units pass head-on in a one-tile corridor", () => {
    const sim = makeSim(undefined, 10);
    heldRow(sim, 4, 0, 9);
    heldRow(sim, 6, 0, 9);
    const east = unit(sim, 1, 5);
    const west = unit(sim, 8, 5);
    order(sim, { type: "move", unitIds: [east], x: 8, y: 5 });
    order(sim, { type: "move", unitIds: [west], x: 1, y: 5 });
    for (let tick = 0; tick < 60; tick++) {
      sim.step();
      assertNoSharedTiles(sim, [east, west]);
    }
    expect(tile(sim, east)).toEqual([8, 5]);
    expect(tile(sim, west)).toEqual([1, 5]);
  });

  it("rotates three units that wait on each other in a ring", () => {
    const sim = makeSim();
    const a = unit(sim, 1, 1);
    const b = unit(sim, 2, 1);
    const c = unit(sim, 2, 2);
    sendAlong(sim, a, [{ x: 2, y: 1 }]);
    sendAlong(sim, b, [{ x: 2, y: 2 }]);
    sendAlong(sim, c, [{ x: 1, y: 1 }]);
    for (let tick = 0; tick < 4; tick++) sim.step();
    expect([tile(sim, a), tile(sim, b), tile(sim, c)]).toEqual([
      [2, 1],
      [2, 2],
      [1, 1],
    ]);
    expect([a, b, c].map((id) => sim.world.store.order[id])).toEqual([0, 0, 0]);
  });

  it("does not rotate units that merely queue behind each other", () => {
    const sim = makeSim();
    const lead = unit(sim, 2, 1);
    const follower = unit(sim, 1, 1);
    sim.world.store.def[lead] = 9;
    sendAlong(sim, lead, [{ x: 3, y: 1 }]);
    sendAlong(sim, follower, [{ x: 2, y: 1 }]);
    for (let tick = 0; tick < 12; tick++) sim.step();
    expect(tile(sim, follower)).toEqual([1, 1]);
    expect(tile(sim, lead)).toEqual([2, 1]);
  });

  it("leaves a ring alone while one member is still stepping", () => {
    const sim = makeSim();
    const lead = unit(sim, 2, 1);
    const follower = unit(sim, 1, 1);
    sendAlong(sim, lead, [{ x: 3, y: 1 }]);
    sendAlong(sim, follower, [{ x: 2, y: 1 }]);
    for (let tick = 0; tick < 6; tick++) sim.step();
    expect(tile(sim, lead)).toEqual([3, 1]);
    expect(tile(sim, follower)).toEqual([2, 1]);
  });

  it("gives up after waiting a long time behind a unit that never moves on", () => {
    const sim = makeSim();
    const stuck = unit(sim, 2, 1);
    sim.world.store.def[stuck] = 9;
    sendAlong(sim, stuck, [{ x: 3, y: 1 }]);
    const waiter = unit(sim, 1, 1);
    sendAlong(sim, waiter, [{ x: 2, y: 1 }]);
    for (let tick = 0; tick < 1199; tick++) sim.step();
    expect(sim.world.store.order[waiter]).toBe(Order.Move);
    sim.step();
    expect(sim.world.store.order[waiter]).toBe(Order.Idle);
    expect(tile(sim, waiter)).toEqual([1, 1]);
  });
});
