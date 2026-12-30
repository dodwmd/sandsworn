import { describe, expect, it } from "vitest";
import { Order } from "../../src/sim/orderState";
import type { Sim } from "../../src/sim/tick";
import {
  assertNoSharedTiles,
  makeSim,
  order,
  tile,
  ticksUntil,
  unit,
} from "./support/orderFixture";

const SIZE = 10;
const WALL_ROWS = [4, 6];
const CORRIDOR_ROW = 5;
const GOAL = { x: 8, y: CORRIDOR_ROW };

function corridor(): Sim {
  const sim = makeSim(undefined, SIZE);
  for (const row of WALL_ROWS) {
    for (let x = 0; x < SIZE; x++) {
      const wall = unit(sim, x, row);
      order(sim, { type: "holdPosition", unitIds: [wall] });
    }
  }
  return sim;
}

function runUntilIdle(sim: Sim, id: number): void {
  ticksUntil(sim, () => sim.world.store.order[id] === Order.Idle);
}

describe("moving through idle units of the same seat", () => {
  it("shoves past an idle friend that blocks a one-tile corridor", () => {
    const sim = corridor();
    const mover = unit(sim, 1, CORRIDOR_ROW);
    const friend = unit(sim, 4, CORRIDOR_ROW);
    order(sim, { type: "move", unitIds: [mover], x: GOAL.x, y: GOAL.y });
    runUntilIdle(sim, mover);
    expect(tile(sim, mover)).toEqual([GOAL.x, GOAL.y]);
    expect(sim.world.store.order[friend]).toBe(Order.Idle);
    assertNoSharedTiles(sim, [mover, friend]);
  });

  it("shoves past a line of idle friends one after another", () => {
    const sim = corridor();
    const mover = unit(sim, 1, CORRIDOR_ROW);
    const friends = [4, 5, 6].map((x) => unit(sim, x, CORRIDOR_ROW));
    order(sim, { type: "move", unitIds: [mover], x: GOAL.x, y: GOAL.y });
    runUntilIdle(sim, mover);
    expect(tile(sim, mover)).toEqual([GOAL.x, GOAL.y]);
    assertNoSharedTiles(sim, [mover, ...friends]);
  });

  it("does not shove a friend that holds position", () => {
    const sim = corridor();
    const mover = unit(sim, 1, CORRIDOR_ROW);
    const guard = unit(sim, 4, CORRIDOR_ROW);
    order(sim, { type: "holdPosition", unitIds: [guard] });
    order(sim, { type: "move", unitIds: [mover], x: GOAL.x, y: GOAL.y });
    runUntilIdle(sim, mover);
    expect(tile(sim, guard)).toEqual([4, CORRIDOR_ROW]);
    expect(tile(sim, mover)[0]).toBeLessThan(4);
  });

  it("does not shove a unit of another seat", () => {
    const sim = corridor();
    const mover = unit(sim, 1, CORRIDOR_ROW);
    const stranger = unit(sim, 4, CORRIDOR_ROW, 1);
    order(sim, { type: "move", unitIds: [mover], x: GOAL.x, y: GOAL.y });
    runUntilIdle(sim, mover);
    expect(tile(sim, stranger)).toEqual([4, CORRIDOR_ROW]);
    expect(tile(sim, mover)[0]).toBeLessThan(4);
  });

  it("shoves a friend that blocks a one-tile corridor running north to south", () => {
    const sim = makeSim(undefined, SIZE);
    for (const column of [4, 6]) {
      for (let y = 0; y < SIZE; y++) {
        const wall = unit(sim, column, y);
        order(sim, { type: "holdPosition", unitIds: [wall] });
      }
    }
    const mover = unit(sim, 5, 1);
    unit(sim, 5, 3);
    order(sim, { type: "move", unitIds: [mover], x: 5, y: 8 });
    runUntilIdle(sim, mover);
    expect(tile(sim, mover)).toEqual([5, 8]);
  });

  it("leaves idle friends alone when the goal stays out of reach anyway", () => {
    const sim = corridor();
    const mover = unit(sim, 1, CORRIDOR_ROW);
    unit(sim, 4, CORRIDOR_ROW);
    const plug = unit(sim, 7, CORRIDOR_ROW);
    order(sim, { type: "holdPosition", unitIds: [plug] });
    order(sim, { type: "move", unitIds: [mover], x: GOAL.x, y: GOAL.y });
    runUntilIdle(sim, mover);
    expect(tile(sim, mover)).toEqual([3, CORRIDOR_ROW]);
  });

  it("steps diagonally between two idle friends", () => {
    const sim = makeSim(undefined, SIZE);
    const mover = unit(sim, 0, 0);
    unit(sim, 1, 0);
    unit(sim, 0, 1);
    order(sim, { type: "move", unitIds: [mover], x: 1, y: 1 });
    runUntilIdle(sim, mover);
    expect(tile(sim, mover)).toEqual([1, 1]);
  });
});
