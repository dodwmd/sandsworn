import { describe, expect, it } from "vitest";
import { EXPLORED } from "../../src/shared/fogState";
import { fromInt } from "../../src/sim/fixed";
import { fogVis } from "../../src/sim/fogSnapshot";
import { hashWorld } from "../../src/sim/hash";
import { SCOUT, withFog } from "./support/fogFixture";

function walk(route: readonly number[]): { grids: number[][]; hash: string } {
  const { sim, add } = withFog();
  const id = add(0, SCOUT, route[0], 4);
  add(1, SCOUT, 28, 28);
  let step = 0;
  sim.systems.push((world) => {
    world.store.x[id] = fromInt(route[Math.min(++step, route.length - 1)]);
  });
  route.forEach(() => sim.step());
  const grids = [0, 1].map((player) => [...fogVis(sim.fog ?? fail(), player)]);
  return { grids, hash: hashWorld(sim.world) };
}

function fail(): never {
  throw new Error("no fog");
}

describe("fog replay", () => {
  it("is reproduced exactly by replaying the same scenario", () => {
    const route = [2, 6, 10, 14, 18, 22];
    expect(walk(route)).toEqual(walk(route));
  });

  it("depends on history: same final world, different explored cells", () => {
    const direct = walk([2, 22, 22, 22, 22, 22]);
    const wandering = walk([2, 8, 14, 22, 22, 22]);
    expect(direct.hash).toBe(wandering.hash);
    const explored = (grid: number[]): number => grid.filter((cell) => cell === EXPLORED).length;
    expect(explored(wandering.grids[0])).toBeGreaterThan(explored(direct.grids[0]));
  });
});
