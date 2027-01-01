import { beforeEach, describe, expect, it, vi } from "vitest";
import type * as PathfindingModule from "../../src/sim/pathfinding";
import { PLANS_PER_TICK } from "../../src/sim/movement";
import { buildShoveLanes } from "./support/shoveLanes";

const searches = vi.hoisted(() => ({ count: 0 }));

vi.mock("../../src/sim/pathfinding", async (importOriginal) => {
  const actual = await importOriginal<typeof PathfindingModule>();
  return {
    ...actual,
    findPath: (...args: Parameters<typeof actual.findPath>) => {
      searches.count++;
      return actual.findPath(...args);
    },
  };
});

const TICKS = 30;

describe("search budget while shoving", () => {
  beforeEach(() => {
    searches.count = 0;
  });

  it("never searches more than PLANS_PER_TICK times in a tick with 16 movers shoving", () => {
    const sim = buildShoveLanes();
    searches.count = 0;
    const perTick: number[] = [];
    for (let tick = 0; tick < TICKS; tick++) {
      const before = searches.count;
      sim.step();
      perTick.push(searches.count - before);
    }
    expect(Math.max(...perTick)).toBeLessThanOrEqual(PLANS_PER_TICK);
  });
});
