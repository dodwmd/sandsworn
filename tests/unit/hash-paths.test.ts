import { describe, expect, it } from "vitest";
import { hashWorld } from "../../src/sim/hash";
import { createWorld, spawnEntity, type Player, type World } from "../../src/sim/world";

const ANY_UNIT_DEF = 3;
const ANY_STRUCTURE_DEF = 4;

const players: Player[] = [
  { id: 0, factionId: "a", supplies: 100, powerProduced: 10, powerUsed: 4, isAI: false },
  { id: 1, factionId: "b", supplies: 50, powerProduced: 0, powerUsed: 0, isAI: true },
];

function makeWorld(): World {
  const world = createWorld({ width: 4, height: 3, seed: 9, players });
  spawnEntity(world, { def: ANY_UNIT_DEF, kind: 1, owner: 0, x: 1, y: 2, hp: 90 });
  spawnEntity(world, { def: ANY_STRUCTURE_DEF, kind: 2, owner: 1, x: 3, y: 1, hp: 40 });
  return world;
}

describe("hashWorld movement state", () => {
  it("changes when a unit's path cursor or tiles change", () => {
    const world = makeWorld();
    world.paths.assign(1, [
      { x: 1, y: 1 },
      { x: 2, y: 1 },
    ]);
    const planned = hashWorld(world);
    world.paths.advance(1);
    const advanced = hashWorld(world);
    world.paths.assign(1, [
      { x: 1, y: 1 },
      { x: 3, y: 1 },
    ]);
    expect(new Set([hashWorld(makeWorld()), planned, advanced, hashWorld(world)]).size).toBe(4);
  });

  it("hashes paths by entity id, not by the order they were assigned", () => {
    const first = makeWorld();
    const second = makeWorld();
    first.paths.assign(0, [{ x: 0, y: 1 }]);
    first.paths.assign(1, [{ x: 2, y: 2 }]);
    second.paths.assign(1, [{ x: 2, y: 2 }]);
    second.paths.assign(0, [{ x: 0, y: 1 }]);
    expect(hashWorld(first)).toBe(hashWorld(second));
  });

  it("tells a path owned by one entity from the same path owned by another", () => {
    const first = makeWorld();
    const second = makeWorld();
    first.paths.assign(0, [{ x: 1, y: 1 }]);
    second.paths.assign(1, [{ x: 1, y: 1 }]);
    expect(hashWorld(first)).not.toBe(hashWorld(second));
  });

  it("hashes the cursors of every slot below the high-water mark", () => {
    const world = makeWorld();
    const before = hashWorld(world);
    world.paths.assign(0, [{ x: 1, y: 1 }]);
    world.paths.advance(0);
    world.paths.clear(0);
    world.paths.advance(1);
    expect(hashWorld(world)).not.toBe(before);
  });
});
