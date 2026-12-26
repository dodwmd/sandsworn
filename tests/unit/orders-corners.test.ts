import { describe, expect, it } from "vitest";
import { Order } from "../../src/sim/orderState";
import { makeSim, order, tile, unit } from "./support/orderFixture";

describe("diagonal steps at execution time", () => {
  it("does not cut the corner between two units that appeared after planning", () => {
    const sim = makeSim();
    const mover = unit(sim, 0, 0);
    order(sim, { type: "move", unitIds: [mover], x: 3, y: 3 });
    sim.step();
    for (const [x, y] of [
      [2, 1],
      [1, 2],
    ]) {
      const holder = unit(sim, x, y);
      order(sim, { type: "holdPosition", unitIds: [holder] });
    }
    const visited = new Set<string>();
    for (let tick = 0; tick < 80; tick++) {
      sim.step();
      visited.add(tile(sim, mover).join(","));
    }
    expect(visited.has("2,2")).toBe(false);
    expect(tile(sim, mover)).toEqual([3, 3]);
    expect(sim.world.store.order[mover]).toBe(Order.Idle);
  });

  it("holds at the corner while one side tile is occupied", () => {
    const sim = makeSim();
    const mover = unit(sim, 0, 0);
    order(sim, { type: "move", unitIds: [mover], x: 2, y: 2 });
    sim.step();
    const holder = unit(sim, 1, 0);
    order(sim, { type: "holdPosition", unitIds: [holder] });
    sim.step();
    expect(tile(sim, mover)).not.toEqual([2, 2]);
  });
});
