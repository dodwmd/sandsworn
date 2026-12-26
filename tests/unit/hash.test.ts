import { describe, expect, it } from "vitest";
import { EntityStore } from "../../src/sim/entities";
import { hashWorld } from "../../src/sim/hash";
import { Fnv1a } from "../../src/sim/fnv1a";
import {
  createWorld,
  despawnEntity,
  spawnEntity,
  type Player,
  type World,
} from "../../src/sim/world";

const players: Player[] = [
  { id: 0, factionId: "a", supplies: 100, powerProduced: 10, powerUsed: 4, isAI: false },
  { id: 1, factionId: "b", supplies: 50, powerProduced: 0, powerUsed: 0, isAI: true },
];

function makeWorld(): World {
  const world = createWorld({ width: 4, height: 3, seed: 9, players });
  spawnEntity(world, { def: 3, kind: 1, owner: 0, x: 1, y: 2, hp: 90 });
  spawnEntity(world, { def: 4, kind: 2, owner: 1, x: 3, y: 1, hp: 40 });
  return world;
}

function storeColumnNames(world: World): string[] {
  return Object.entries(world.store)
    .filter(([, value]) => ArrayBuffer.isView(value))
    .map(([name]) => name);
}

function sortedNames(names: readonly string[]): string[] {
  const copy = [...names];
  copy.sort((a, b) => a.localeCompare(b));
  return copy;
}

const hashedWorldFields = ["grid", "paths", "players", "rngState", "store", "tick"];
const excludedWorldFields = ["events"];

describe("hashWorld", () => {
  it("returns eight lowercase hex digits", () => {
    expect(hashWorld(makeWorld())).toMatch(/^[0-9a-f]{8}$/);
  });

  it("matches the pinned algorithm output", () => {
    expect(hashWorld(makeWorld())).toBe("1f209eee");
  });

  it("zero-pads digests below 0x10000000 to eight characters", () => {
    const hash = new Fnv1a();
    hash.int(4);
    expect(hash.digest()).toBe("0ae4f8d1");
  });

  it("is equal for identical state", () => {
    expect(hashWorld(makeWorld())).toBe(hashWorld(makeWorld()));
  });

  it.each(storeColumnNames(makeWorld()))("changes when entity column %s changes", (column) => {
    const world = makeWorld();
    const before = hashWorld(world);
    (world.store as unknown as Record<string, Int32Array>)[column][1] += 1;
    expect(hashWorld(world)).not.toBe(before);
  });

  it("discovers typed-array columns but not private bookkeeping", () => {
    const names = storeColumnNames(makeWorld());
    expect(names).toEqual(expect.arrayContaining(["aliveFlags", "timer"]));
    expect(names).not.toContain("resetFields");
  });

  it("accounts for every world field as hashed or explicitly excluded", () => {
    const accountedFor = [...hashedWorldFields, ...excludedWorldFields];
    expect(sortedNames(Object.keys(makeWorld()))).toEqual(sortedNames(accountedFor));
  });

  it.each(["terrains", "glints", "slabs"] as const)("changes when grid %s changes", (column) => {
    const world = makeWorld();
    const before = hashWorld(world);
    world.grid[column][5] += 1;
    expect(hashWorld(world)).not.toBe(before);
  });

  it("changes with the tick and the rng state", () => {
    const base = hashWorld(makeWorld());
    const ticked = makeWorld();
    ticked.tick++;
    const reseeded = makeWorld();
    reseeded.rngState++;
    expect(hashWorld(ticked)).not.toBe(base);
    expect(hashWorld(reseeded)).not.toBe(base);
  });

  it.each([
    ["id", (p: Player) => p.id++],
    ["factionId", (p: Player) => (p.factionId = "c")],
    ["supplies", (p: Player) => p.supplies++],
    ["powerProduced", (p: Player) => p.powerProduced++],
    ["powerUsed", (p: Player) => p.powerUsed++],
    ["isAI", (p: Player) => (p.isAI = !p.isAI)],
  ])("changes when player %s changes", (_name, mutate) => {
    const world = makeWorld();
    const before = hashWorld(world);
    mutate(world.players[1]);
    expect(hashWorld(world)).not.toBe(before);
  });

  it("does not depend on player object key order", () => {
    const world = makeWorld();
    const before = hashWorld(world);
    const [first] = world.players;
    world.players[0] = {
      isAI: first.isAI,
      powerUsed: first.powerUsed,
      powerProduced: first.powerProduced,
      supplies: first.supplies,
      factionId: first.factionId,
      id: first.id,
    };
    expect(hashWorld(world)).toBe(before);
  });

  it("depends on player order", () => {
    const world = makeWorld();
    const before = hashWorld(world);
    world.players.reverse();
    expect(hashWorld(world)).not.toBe(before);
  });

  it("distinguishes swapped x and y and swapped entity order", () => {
    const base = createWorld({ width: 4, height: 4, seed: 1, players });
    const swappedAxes = createWorld({ width: 4, height: 4, seed: 1, players });
    const swappedOrder = createWorld({ width: 4, height: 4, seed: 1, players });
    spawnEntity(base, { def: 1, kind: 1, owner: 0, x: 1, y: 2, hp: 5 });
    spawnEntity(swappedAxes, { def: 1, kind: 1, owner: 0, x: 2, y: 1, hp: 5 });
    spawnEntity(base, { def: 2, kind: 1, owner: 0, x: 0, y: 0, hp: 5 });
    spawnEntity(swappedOrder, { def: 2, kind: 1, owner: 0, x: 0, y: 0, hp: 5 });
    spawnEntity(swappedOrder, { def: 1, kind: 1, owner: 0, x: 1, y: 2, hp: 5 });
    expect(hashWorld(swappedAxes)).not.toBe(hashWorld(base));
    expect(hashWorld(swappedOrder)).not.toBe(hashWorld(base));
  });

  it("distinguishes grid dimensions with equal cell counts", () => {
    const wide = createWorld({ width: 6, height: 2, seed: 1, players });
    const tall = createWorld({ width: 2, height: 6, seed: 1, players });
    expect(hashWorld(wide)).not.toBe(hashWorld(tall));
  });

  it("ignores store capacity and slots above the high-water mark", () => {
    const small = makeWorld();
    const large = makeWorld();
    const bigger = new EntityStore(8192);
    for (const id of large.store.alive()) {
      bigger.alloc();
      bigger.x[id] = large.store.x[id];
      bigger.y[id] = large.store.y[id];
      bigger.def[id] = large.store.def[id];
      bigger.kind[id] = large.store.kind[id];
      bigger.owner[id] = large.store.owner[id];
      bigger.hp[id] = large.store.hp[id];
    }
    const resized: World = { ...large, store: bigger };
    resized.store.x[5000] = 77;
    small.store.x[4000] = 55;
    expect(hashWorld(resized)).toBe(hashWorld(small));
  });

  it("hashes dead slots below the high-water mark because their generation shapes future handles", () => {
    const recycledOnce = makeWorld();
    const recycledTwice = makeWorld();
    despawnEntity(recycledOnce, 1);
    despawnEntity(recycledTwice, 1);
    const reborn = spawnEntity(recycledTwice, { def: 1, kind: 1, owner: 0, x: 0, y: 0, hp: 1 });
    despawnEntity(recycledTwice, reborn);
    expect([...recycledOnce.store.alive()]).toEqual([...recycledTwice.store.alive()]);
    expect(recycledOnce.store.highWater).toBe(recycledTwice.store.highWater);
    expect(hashWorld(recycledTwice)).not.toBe(hashWorld(recycledOnce));
  });

  it("distinguishes multi-character strings that differ after the first character", () => {
    const digestOf = (value: string): string => {
      const hash = new Fnv1a();
      hash.text(value);
      return hash.digest();
    };
    expect(digestOf("ab")).not.toBe(digestOf("ac"));
    const first = makeWorld();
    const second = makeWorld();
    first.players[0].factionId = "ab";
    second.players[0].factionId = "ac";
    expect(hashWorld(first)).not.toBe(hashWorld(second));
  });

  it("hashes a dead slot's non-generation columns too, as every slot below the high-water mark is hashed", () => {
    const clean = makeWorld();
    const dirty = makeWorld();
    despawnEntity(clean, 1);
    despawnEntity(dirty, 1);
    dirty.store.x[1] = 9;
    expect(hashWorld(dirty)).not.toBe(hashWorld(clean));
  });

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

  it("ignores transient events", () => {
    const world = makeWorld();
    const before = hashWorld(world);
    world.events.push({ type: "victory", player: 0 });
    expect(hashWorld(world)).toBe(before);
  });
});
