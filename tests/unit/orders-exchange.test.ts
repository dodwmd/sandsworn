import { describe, expect, it } from "vitest";
import { HarvestState } from "../../src/sim/harvestState";
import { ONE } from "../../src/sim/fixed";
import { issueStop } from "../../src/sim/orders";
import { Order } from "../../src/sim/orderState";
import { makeSim, order, tile, unit } from "./support/orderFixture";
import type { Sim } from "../../src/sim/tick";

function sendAlong(sim: Sim, id: number, steps: { x: number; y: number }[]): void {
  const end = steps[steps.length - 1];
  const { store, paths } = sim.world;
  store.order[id] = Order.Move;
  store.destX[id] = end.x;
  store.destY[id] = end.y;
  paths.assign(id, steps);
}

interface Trace {
  longest: number;
  overlaps: number;
}

function run(sim: Sim, ids: number[], ticks: number, before?: (tick: number) => void): Trace {
  const { store } = sim.world;
  const trace = { longest: 0, overlaps: 0 };
  for (let tick = 0; tick < ticks; tick++) {
    before?.(tick);
    const from = ids.map((id) => [store.x[id], store.y[id]]);
    sim.step();
    ids.forEach((id, index) => {
      const jump = Math.max(
        Math.abs(store.x[id] - from[index][0]),
        Math.abs(store.y[id] - from[index][1]),
      );
      trace.longest = Math.max(trace.longest, jump);
    });
    for (const [a, b] of ids.flatMap((a, i) => ids.slice(i + 1).map((b) => [a, b]))) {
      const close =
        Math.abs(store.x[a] - store.x[b]) < ONE / 4 && Math.abs(store.y[a] - store.y[b]) < ONE / 4;
      if (close) trace.overlaps++;
    }
  }
  return trace;
}

describe("a waiter that is halfway through a step is not exchanged", () => {
  it.each([
    [
      [5, 4],
      [5, 9],
    ],
    [
      [3, 5],
      [9, 5],
    ],
    [
      [3, 4],
      [9, 7],
    ],
    [
      [6, 4],
      [2, 7],
    ],
  ] as [[number, number], [number, number]][])("walker from %j to %j", (from, to) => {
    const sim = makeSim(ONE / 4, 12);
    const walker = unit(sim, from[0], from[1]);
    const waiter = unit(sim, 4, 5);
    order(sim, { type: "move", unitIds: [waiter], x: 9, y: 5 });
    sim.step();
    sim.world.store.state[waiter] = HarvestState.Waiting;
    issueStop(sim.world, waiter);
    order(sim, { type: "move", unitIds: [walker], x: to[0], y: to[1] });
    const trace = run(sim, [walker, waiter], 24);
    expect(trace.overlaps).toBe(0);
    expect(trace.longest).toBeLessThanOrEqual(ONE);
  });
});

describe("an exchange moves both units on both axes", () => {
  it.each([
    ["vertical", [5, 4], [5, 7], [5, 5]],
    ["diagonal", [4, 4], [7, 7], [5, 5]],
    ["horizontal", [4, 5], [7, 5], [5, 5]],
  ] as [string, [number, number], [number, number], [number, number]][])(
    "%s",
    (_name, from, to, waiterAt) => {
      const sim = makeSim(ONE / 4, 12);
      const walker = unit(sim, from[0], from[1]);
      const waiter = unit(sim, waiterAt[0], waiterAt[1]);
      sim.world.store.state[waiter] = HarvestState.Waiting;
      order(sim, { type: "move", unitIds: [walker], x: to[0], y: to[1] });
      let swapped = false;
      for (let tick = 0; tick < 12 && !swapped; tick++) {
        sim.step();
        swapped = tile(sim, waiter)[0] === from[0] && tile(sim, waiter)[1] === from[1];
      }
      expect(swapped).toBe(true);
      expect(tile(sim, walker)).toEqual(waiterAt);
      expect(sim.world.store.x[waiter] % ONE).toBe(0);
      expect(sim.world.store.y[waiter] % ONE).toBe(0);
    },
  );
});

describe("a unit is exchanged at most once in a tick", () => {
  it("does not rotate a unit again after it exchanged with a waiter", () => {
    const sim = makeSim(ONE / 8, 12);
    const mover = unit(sim, 4, 5);
    const waiter = unit(sim, 5, 5);
    const north = unit(sim, 5, 4);
    const east = unit(sim, 6, 5);
    sendAlong(sim, mover, [
      { x: 5, y: 5 },
      { x: 6, y: 5 },
      { x: 7, y: 5 },
    ]);
    sendAlong(sim, north, [
      { x: 4, y: 5 },
      { x: 3, y: 5 },
    ]);
    sendAlong(sim, east, [
      { x: 5, y: 4 },
      { x: 5, y: 3 },
    ]);
    const trace = run(sim, [mover, waiter, north, east], 12, (tick) => {
      if (tick === 2) sim.world.store.state[waiter] = HarvestState.Waiting;
    });
    expect(trace.longest).toBeLessThanOrEqual(ONE);
  });
});
