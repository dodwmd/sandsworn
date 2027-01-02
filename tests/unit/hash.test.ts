import { describe, expect, it } from "vitest";
import { atTicks, expectGolden } from "../golden/golden";
import { EntityStore } from "../../src/sim/entities";
import { hashWorld } from "../../src/sim/hash";
import { Fnv1a } from "../../src/sim/fnv1a";
import type { QueueItem } from "../../src/sim/production-state";
import {
  createWorld,
  despawnEntity,
  spawnEntity,
  type Player,
  type World,
} from "../../src/sim/world";

const ANY_UNIT_DEF = 3;
const ANY_STRUCTURE_DEF = 4;
const DEF_A = 1;
const DEF_B = 2;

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

const hashedWorldFields = [
  "battle",
  "grid",
  "orderQueue",
  "paths",
  "players",
  "production",
  "rngState",
  "store",
  "submerged",
  "tick",
  "vibration",
];
const excludedWorldFields = ["events"];

const queueItem: QueueItem = {
  id: 0,
  player: 0,
  producerId: 1,
  producerGen: 0,
  index: 2,
  cost: 100,
  total: 5000,
  hp: 30,
  buildSpeed: 1000,
  progress: 1000,
  spent: 20,
  ready: false,
};

function withProduction(): World {
  const world = makeWorld();
  world.production.items.push({ ...queueItem }, { ...queueItem, id: 1, producerId: -1 });
  world.production.nextItemId = 2;
  world.production.rally.set(1, { x: 3, y: 2, gen: 0 });
  world.production.rally.set(0, { x: 1, y: 1, gen: 0 });
  return world;
}

describe("hashWorld production state", () => {
  it.each(Object.keys(queueItem).filter((key) => key !== "ready"))(
    "changes when queue item field %s changes",
    (field) => {
      const world = withProduction();
      const before = hashWorld(world);
      const item = world.production.items[0] as unknown as Record<string, number>;
      item[field] += 1;
      expect(hashWorld(world)).not.toBe(before);
    },
  );

  it("changes when a queue item becomes ready", () => {
    const world = withProduction();
    const before = hashWorld(world);
    world.production.items[0].ready = true;
    expect(hashWorld(world)).not.toBe(before);
  });

  it("changes with the next item id, the item order and the item count", () => {
    const base = hashWorld(withProduction());
    const renumbered = withProduction();
    renumbered.production.nextItemId++;
    const reordered = withProduction();
    reordered.production.items.reverse();
    const shorter = withProduction();
    shorter.production.items.pop();
    expect(hashWorld(renumbered)).not.toBe(base);
    expect(hashWorld(reordered)).not.toBe(base);
    expect(hashWorld(shorter)).not.toBe(base);
  });

  it.each(["x", "y", "gen"] as const)("changes when a rally point %s changes", (field) => {
    const world = withProduction();
    const before = hashWorld(world);
    const point = world.production.rally.get(1);
    if (!point) throw new Error("rally");
    world.production.rally.set(1, { ...point, [field]: point[field] + 1 });
    expect(hashWorld(world)).not.toBe(before);
  });

  it("changes when a rally point moves to another producer or is removed", () => {
    const base = hashWorld(withProduction());
    const moved = withProduction();
    const point = moved.production.rally.get(1);
    if (!point) throw new Error("rally");
    moved.production.rally.delete(1);
    moved.production.rally.set(2, point);
    const removed = withProduction();
    removed.production.rally.delete(1);
    expect(hashWorld(moved)).not.toBe(base);
    expect(hashWorld(removed)).not.toBe(base);
  });

  it("does not depend on the insertion order of rally points", () => {
    const first = withProduction();
    const second = withProduction();
    second.production.rally.clear();
    second.production.rally.set(0, { x: 1, y: 1, gen: 0 });
    second.production.rally.set(1, { x: 3, y: 2, gen: 0 });
    expect(hashWorld(second)).toBe(hashWorld(first));
  });
});

const leg = { order: 1, x: 4, y: 5, targetId: -1, targetGen: 0 };

describe("hashWorld order queues", () => {
  const queued = (): World => {
    const world = makeWorld();
    world.orderQueue.append(2, leg);
    world.orderQueue.append(1, { ...leg, order: 3 });
    return world;
  };

  it("changes when a leg is added", () => {
    const more = queued();
    more.orderQueue.append(2, leg);
    expect(hashWorld(more)).not.toBe(hashWorld(queued()));
    expect(hashWorld(queued())).not.toBe(hashWorld(makeWorld()));
  });

  it.each(Object.keys(leg))("changes when leg field %s changes", (field) => {
    const world = makeWorld();
    world.orderQueue.append(2, { ...leg, [field]: leg[field as keyof typeof leg] + 1 });
    const base = makeWorld();
    base.orderQueue.append(2, leg);
    expect(hashWorld(world)).not.toBe(hashWorld(base));
  });

  it("changes with which unit holds the leg and with the order of legs", () => {
    const other = makeWorld();
    other.orderQueue.append(3, leg);
    const base = makeWorld();
    base.orderQueue.append(2, leg);
    expect(hashWorld(other)).not.toBe(hashWorld(base));
    const forward = makeWorld();
    forward.orderQueue.append(2, leg);
    forward.orderQueue.append(2, { ...leg, x: 9 });
    const backward = makeWorld();
    backward.orderQueue.append(2, { ...leg, x: 9 });
    backward.orderQueue.append(2, leg);
    expect(hashWorld(forward)).not.toBe(hashWorld(backward));
  });

  it("does not depend on the order units were queued in", () => {
    const reversed = makeWorld();
    reversed.orderQueue.append(1, { ...leg, order: 3 });
    reversed.orderQueue.append(2, leg);
    expect(hashWorld(reversed)).toBe(hashWorld(queued()));
  });
});

describe("hashWorld vibration state", () => {
  it("changes when a vibration cell changes and when it changes back", () => {
    const world = makeWorld();
    const before = hashWorld(world);
    world.vibration.emit(1, 1, 5);
    expect(hashWorld(world)).not.toBe(before);
    world.vibration.cells.fill(0);
    expect(hashWorld(world)).toBe(before);
  });

  it("distinguishes the same total vibration in different cells", () => {
    const first = makeWorld();
    const second = makeWorld();
    first.vibration.cells[0] = 3;
    second.vibration.cells[1] = 3;
    expect(hashWorld(first)).not.toBe(hashWorld(second));
  });
});

describe("hashWorld", () => {
  it("returns eight lowercase hex digits", () => {
    expect(hashWorld(makeWorld())).toMatch(/^[0-9a-f]{8}$/);
  });

  it("matches the pinned algorithm output", () => {
    expectGolden("hash.make-world", atTicks([0], [hashWorld(makeWorld())]));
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
    spawnEntity(base, { def: DEF_A, kind: 1, owner: 0, x: 1, y: 2, hp: 5 });
    spawnEntity(swappedAxes, { def: DEF_A, kind: 1, owner: 0, x: 2, y: 1, hp: 5 });
    spawnEntity(base, { def: DEF_B, kind: 1, owner: 0, x: 0, y: 0, hp: 5 });
    spawnEntity(swappedOrder, { def: DEF_B, kind: 1, owner: 0, x: 0, y: 0, hp: 5 });
    spawnEntity(swappedOrder, { def: DEF_A, kind: 1, owner: 0, x: 1, y: 2, hp: 5 });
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
    const reborn = spawnEntity(recycledTwice, { def: DEF_A, kind: 1, owner: 0, x: 0, y: 0, hp: 1 });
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

  it("ignores transient events", () => {
    const world = makeWorld();
    const before = hashWorld(world);
    world.events.push({ type: "victory", player: 0 });
    expect(hashWorld(world)).toBe(before);
  });
});
