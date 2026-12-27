import { describe, expect, it } from "vitest";
import { ONE } from "../../src/sim/fixed";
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

function perimeter(width: number, height: number): number[][] {
  const tiles: number[][] = [];
  for (let x = 0; x < width - 1; x++) tiles.push([x, 0]);
  for (let y = 0; y < height - 1; y++) tiles.push([width - 1, y]);
  for (let x = width - 1; x > 0; x--) tiles.push([x, height - 1]);
  for (let y = height - 1; y > 0; y--) tiles.push([0, y]);
  return tiles;
}

function ringOf(corners: number[][]): {
  step: () => void;
  tiles: () => number[][];
  orders: () => number[];
  start: number[][];
} {
  const sim = makeSim(undefined, 12);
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

  it("rotates a ring of thirty-two but not a ring of thirty-four", () => {
    const small = perimeter(9, 9);
    const large = perimeter(9, 10);
    const rotated = ringOf(small);
    const stuck = ringOf(large);
    for (let tick = 0; tick < 6; tick++) {
      rotated.step();
      stuck.step();
    }
    expect(rotated.tiles()).toEqual([...small.slice(1), small[0]]);
    expect(stuck.tiles()).toEqual(stuck.start);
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

  it("does not rotate a ring of thirty-three either", () => {
    const tiles = perimeter(9, 10).filter(([x, y]) => x !== 8 || y !== 0);
    const ring = ringOf(tiles);
    for (let tick = 0; tick < 6; tick++) ring.step();
    expect(ring.tiles()).toEqual(ring.start);
  });

  it("gives up on a ring too large to rotate only after waiting a long time", () => {
    const ring = ringOf(perimeter(9, 10));
    for (let tick = 0; tick < 1199; tick++) ring.step();
    expect(ring.orders()).toEqual(Array<number>(34).fill(Order.Move));
    ring.step();
    expect(ring.orders()).toEqual(Array<number>(34).fill(Order.Idle));
    expect(ring.tiles()).toEqual(ring.start);
  });

  it.each([
    [2, 2, 2],
    [3, 3, 3],
    [3, 4, 5],
    [5, 5, 3],
    [9, 9, 5],
  ])(
    "moves no unit more than a tile in a tick in a %ix%i ring with %i-step paths",
    (w, h, laps) => {
      const corners = perimeter(w, h);
      const sim = makeSim(ONE / 4, 12);
      const ids = corners.map(([x, y]) => unit(sim, x, y));
      ids.forEach((id, index) => {
        const steps = Array.from({ length: laps }, (_, lap) => {
          const [x, y] = corners[(index + lap + 1) % corners.length];
          return { x, y };
        });
        sendAlong(sim, id, steps);
      });
      const { store } = sim.world;
      let longest = 0;
      for (let tick = 0; tick < 200; tick++) {
        const before = ids.map((id) => [store.x[id], store.y[id]]);
        sim.step();
        ids.forEach((id, index) => {
          const jump = Math.max(
            Math.abs(store.x[id] - before[index][0]),
            Math.abs(store.y[id] - before[index][1]),
          );
          longest = Math.max(longest, jump);
        });
      }
      expect(longest).toBeLessThanOrEqual(ONE);
    },
  );
});
