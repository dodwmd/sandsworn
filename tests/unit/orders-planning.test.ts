import { describe, expect, it, vi } from "vitest";
import { ONE } from "../../src/sim/fixed";
import { PLANS_PER_TICK } from "../../src/sim/movement";
import { makeSim, order, unit } from "./support/orderFixture";

describe("path planning budget", () => {
  it("plans at most the budget per tick and every unit eventually gets a path", () => {
    const sim = makeSim(ONE / 4, 60);
    const ids: number[] = [];
    for (let row = 0; row < 15; row++) {
      for (let column = 0; column < 20; column++) ids.push(unit(sim, column, row));
    }
    const assign = vi.spyOn(sim.world.paths, "assign");
    order(sim, { type: "move", unitIds: ids, x: 50, y: 50 });
    const planned = new Set<number>();
    let busiest = 0;
    for (let tick = 0; tick < 60; tick++) {
      assign.mockClear();
      sim.step();
      busiest = Math.max(busiest, assign.mock.calls.length);
      for (const [id] of assign.mock.calls) planned.add(id);
    }
    expect(busiest).toBeGreaterThan(0);
    expect(PLANS_PER_TICK).toBe(8);
    expect(busiest).toBe(PLANS_PER_TICK);
    expect(planned.size).toBe(ids.length);
  });

  it("plans in ascending id order", () => {
    const sim = makeSim(ONE / 4, 30);
    const ids = [0, 1, 2, 3, 4].map((column) => unit(sim, column, 0));
    const assign = vi.spyOn(sim.world.paths, "assign");
    order(sim, { type: "move", unitIds: [...ids].reverse(), x: 20, y: 20 });
    sim.step();
    expect(assign.mock.calls.map(([id]) => id)).toEqual(ids);
  });
});
