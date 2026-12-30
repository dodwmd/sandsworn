import { describe, expect, it } from "vitest";
import { HarvestState } from "../../src/sim/harvestState";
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
const LONG_SIZE = 20;
const WALL_ROWS = [4, 6];
const CORRIDOR_ROW = 5;
const LATE_HOLD_TICKS = 60;
const QUEUE_TICKS = 150;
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

  it.each([3, 5, 8, 12])("shoves past a line of %i idle friends one after another", (count) => {
    const sim = makeSim(undefined, LONG_SIZE);
    for (const row of WALL_ROWS) {
      for (let x = 0; x < LONG_SIZE; x++) {
        order(sim, { type: "holdPosition", unitIds: [unit(sim, x, row)] });
      }
    }
    const mover = unit(sim, 0, CORRIDOR_ROW);
    const friends = Array.from({ length: count }, (_, i) => unit(sim, 2 + i, CORRIDOR_ROW));
    const goal = { x: LONG_SIZE - 1, y: CORRIDOR_ROW };
    order(sim, { type: "move", unitIds: [mover], x: goal.x, y: goal.y });
    runUntilIdle(sim, mover);
    expect(tile(sim, mover)).toEqual([goal.x, goal.y]);
    for (const friend of friends) expect(sim.world.store.order[friend]).toBe(Order.Idle);
    assertNoSharedTiles(sim, [mover, ...friends]);
  });

  it("does not move a harvester that is unloading", () => {
    const sim = corridor();
    const mover = unit(sim, 1, CORRIDOR_ROW);
    const harvester = unit(sim, 4, CORRIDOR_ROW);
    sim.world.store.state[harvester] = HarvestState.Unloading;
    order(sim, { type: "move", unitIds: [mover], x: GOAL.x, y: GOAL.y });
    runUntilIdle(sim, mover);
    expect(tile(sim, harvester)).toEqual([4, CORRIDOR_ROW]);
    expect(tile(sim, mover)[0]).toBeLessThan(4);
  });

  it("does not swap with a unit that is about to move off the first tile", () => {
    const sim = corridor();
    const mover = unit(sim, 1, CORRIDOR_ROW);
    const leaving = unit(sim, 2, CORRIDOR_ROW);
    unit(sim, 3, CORRIDOR_ROW);
    sim.world.store.order[leaving] = Order.Move;
    sim.world.store.destX[leaving] = 2;
    sim.world.store.destY[leaving] = CORRIDOR_ROW;
    order(sim, { type: "move", unitIds: [mover], x: GOAL.x, y: GOAL.y });
    sim.step();
    expect(tile(sim, mover)).toEqual([1, CORRIDOR_ROW]);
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

  it("reaches a tile diagonally behind two idle friends", () => {
    const sim = makeSim(undefined, SIZE);
    const mover = unit(sim, 0, 0);
    unit(sim, 1, 0);
    unit(sim, 0, 1);
    order(sim, { type: "move", unitIds: [mover], x: 1, y: 1 });
    runUntilIdle(sim, mover);
    expect(tile(sim, mover)).toEqual([1, 1]);
  });

  it("does not shove a friend that was ordered to hold after the route was planned", () => {
    const sim = corridor();
    const mover = unit(sim, 1, CORRIDOR_ROW);
    const friend = unit(sim, 3, CORRIDOR_ROW);
    order(sim, { type: "move", unitIds: [mover], x: GOAL.x, y: GOAL.y });
    sim.step();
    order(sim, { type: "holdPosition", unitIds: [friend] });
    for (let tick = 0; tick < LATE_HOLD_TICKS; tick++) sim.step();
    expect(tile(sim, friend)).toEqual([3, CORRIDOR_ROW]);
    expect(tile(sim, mover)[0]).toBeLessThan(3);
  });

  it("keeps a unit queued behind the mover off the tile the shoved friend walks into", () => {
    const sim = corridor();
    const queued = unit(sim, 0, CORRIDOR_ROW);
    const mover = unit(sim, 1, CORRIDOR_ROW);
    const friend = unit(sim, 2, CORRIDOR_ROW);
    order(sim, { type: "move", unitIds: [queued, mover], x: GOAL.x, y: GOAL.y });
    for (let tick = 0; tick < QUEUE_TICKS; tick++) {
      sim.step();
      assertNoSharedTiles(sim, [queued, mover, friend]);
    }
  });
});
