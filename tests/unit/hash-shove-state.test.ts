import { describe, expect, it } from "vitest";
import { hashWorld } from "../../src/sim/hash";
import { createWorld } from "../../src/sim/world";

const STEPS = [
  { x: 1, y: 0 },
  { x: 2, y: 0 },
];

function worldWith(prepare: (world: ReturnType<typeof createWorld>) => void): string {
  const world = createWorld({ width: 4, height: 3, seed: 9, players: [] });
  world.paths.assign(1, STEPS, []);
  world.paths.assign(2, STEPS, []);
  prepare(world);
  return hashWorld(world);
}

describe("hashWorld shove state", () => {
  it("changes with the tiles a route was planned through a friend on", () => {
    const plain = worldWith(() => undefined);
    const through = worldWith((world) => {
      world.paths.assign(1, STEPS, [STEPS[1]]);
    });
    const other = worldWith((world) => {
      world.paths.assign(1, STEPS, [STEPS[0]]);
    });
    expect(through).not.toBe(plain);
    expect(other).not.toBe(through);
  });

  it("changes with the unit a crossing pair trades tiles with", () => {
    const plain = worldWith(() => undefined);
    const crossing = worldWith((world) => {
      world.paths.link(1, 2);
    });
    expect(crossing).not.toBe(plain);
  });
});
