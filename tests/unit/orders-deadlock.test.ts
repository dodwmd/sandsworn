import { describe, expect, it } from "vitest";
import { Order } from "../../src/sim/orderState";
import {
  IMMOBILE_UNIT_DEF,
  assertNoSharedTiles,
  makeSim,
  order,
  tile,
  unit,
} from "./support/orderFixture";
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

function ringOf(corners: number[][]): {
  step: () => void;
  tiles: () => number[][];
  orders: () => number[];
  start: number[][];
} {
  const sim = makeSim(undefined, 8);
  const ids = corners.map(([x, y]) => unit(sim, x, y));
  ids.forEach((id, index) => {
    const [x, y] = corners[(index + 1) % corners.length];
    sendAlong(sim, id, [{ x, y }]);
  });
  return {
    step: () => sim.step(),
    tiles: () => ids.map((id) => tile(sim, id)),
    orders: () => ids.map((id) => sim.world.store.order[id]),
    start: corners,
  };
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

  it("rotates a ring of eight but not a ring of nine", () => {
    const perimeter = [
      [0, 0],
      [1, 0],
      [2, 0],
      [2, 1],
      [2, 2],
      [1, 2],
      [0, 2],
      [0, 1],
    ];
    const eight = ringOf(perimeter);
    const nine = ringOf([
      [0, 0],
      [1, 0],
      [2, 0],
      [3, 1],
      [3, 2],
      [2, 2],
      [1, 2],
      [0, 2],
      [0, 1],
    ]);
    for (let tick = 0; tick < 6; tick++) {
      eight.step();
      nine.step();
    }
    expect(eight.tiles()).toEqual([...perimeter.slice(1), perimeter[0]]);
    expect(nine.tiles()).toEqual(nine.start);
  });

  it("ignores a neighbour whose path is already exhausted", () => {
    const sim = makeSim();
    const walker = unit(sim, 0, 0);
    const spent = unit(sim, 1, 0);
    sim.world.store.def[spent] = IMMOBILE_UNIT_DEF;
    sendAlong(sim, spent, [{ x: 0, y: 0 }]);
    sim.world.paths.advance(spent);
    sendAlong(sim, walker, [{ x: 1, y: 0 }]);
    for (let tick = 0; tick < 12; tick++) sim.step();
    expect([tile(sim, walker), tile(sim, spent)]).toEqual([
      [0, 0],
      [1, 0],
    ]);
  });

  it("gives up behind a unit that cannot move, which holds no move order", () => {
    const sim = makeSim(undefined, 10);
    heldRow(sim, 4, 0, 9);
    heldRow(sim, 6, 0, 9);
    const lead = unit(sim, 5, 5);
    const follower = unit(sim, 4, 5);
    sim.world.store.def[lead] = IMMOBILE_UNIT_DEF;
    order(sim, { type: "move", unitIds: [lead], x: 9, y: 5 });
    order(sim, { type: "move", unitIds: [follower], x: 8, y: 5 });
    for (let tick = 0; tick < 40; tick++) sim.step();
    expect(sim.world.store.order[lead]).toBe(Order.Idle);
    expect(sim.world.store.order[follower]).toBe(Order.Idle);
    expect(tile(sim, follower)).toEqual([4, 5]);
    expect(tile(sim, lead)).toEqual([5, 5]);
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

  it("gives up on a ring too large to rotate only after waiting a long time", () => {
    const nine = ringOf([
      [0, 0],
      [1, 0],
      [2, 0],
      [3, 1],
      [3, 2],
      [2, 2],
      [1, 2],
      [0, 2],
      [0, 1],
    ]);
    for (let tick = 0; tick < 1199; tick++) nine.step();
    expect(nine.orders()).toEqual(Array<number>(9).fill(Order.Move));
    nine.step();
    expect(nine.orders()).toEqual(Array<number>(9).fill(Order.Idle));
    expect(nine.tiles()).toEqual(nine.start);
  });
});
