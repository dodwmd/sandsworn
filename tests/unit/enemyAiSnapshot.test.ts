import { describe, expect, it } from "vitest";
import type { AiSnapshot } from "../../src/ai/types";
import { buildAiSnapshot } from "../../src/sim/enemyAiSnapshot";
import type { AiView } from "../../src/sim/enemyAiView";
import { EntityKind } from "../../src/sim/defs";
import { Fog } from "../../src/sim/fog";
import { fromInt } from "../../src/sim/fixed";
import { Order } from "../../src/sim/orderState";
import { STRUCTURE_QUEUE, type QueueItem } from "../../src/sim/production-state";
import { spawnEntity, type World } from "../../src/sim/world";
import { aiWorld, defs, ENEMY_SEAT } from "./support/enemyAiFixture";

const PLAYER_YARD = 0;
const ENEMY_YARD = 1;
const NEUTRAL = -1;

function viewOf(
  world: World,
  fog?: Fog,
  glintFields: AiView["glintFields"] = [],
  candidates: readonly string[] = [],
): AiView {
  return { world, defs, fog, glintFields, candidates };
}

function unitIndex(id: string): number {
  return defs.unit(id)?.index ?? -1;
}

function structureIndex(id: string): number {
  return defs.structure(id)?.index ?? -1;
}

function spawn(world: World, defId: string, owner: number, at: { x: number; y: number }): number {
  const structure = defs.structure(defId);
  const entry = structure ?? defs.unit(defId);
  return spawnEntity(world, {
    def: entry?.index ?? -1,
    kind: structure ? EntityKind.structure : EntityKind.unit,
    owner,
    x: fromInt(at.x),
    y: fromInt(at.y),
    hp: 10,
  });
}

function addItem(world: World, patch: Partial<QueueItem>): number {
  const id = world.production.nextItemId++;
  world.production.items.push({
    id,
    player: ENEMY_SEAT,
    producerId: STRUCTURE_QUEUE,
    producerGen: 0,
    index: structureIndex("power"),
    cost: 150,
    total: 200000,
    hp: 800,
    buildSpeed: 1000,
    progress: 0,
    spent: 0,
    ready: false,
    ...patch,
  });
  return id;
}

function snapshotOf(world: World, fog?: Fog, glint: AiView["glintFields"] = []): AiSnapshot {
  return buildAiSnapshot(viewOf(world, fog, glint), ENEMY_SEAT);
}

describe("buildAiSnapshot ownership", () => {
  it("reports the seat, its supplies and only its own structures", () => {
    const world = aiWorld();
    world.players[ENEMY_SEAT].supplies = 321;
    const snapshot = snapshotOf(world);
    expect(snapshot.player).toBe(ENEMY_SEAT);
    expect(snapshot.supplies).toBe(321);
    expect(snapshot.structures).toEqual([{ id: ENEMY_YARD, defId: "yard", x: 13, y: 7 }]);
  });

  it("lists own units with an activity taken from their order", () => {
    const world = aiWorld();
    const idle = spawn(world, "infantry", ENEMY_SEAT, { x: 12, y: 10 });
    const moving = spawn(world, "scout-buggy", ENEMY_SEAT, { x: 14, y: 11 });
    spawn(world, "infantry", 0, { x: 3, y: 9 });
    world.store.order[moving] = Order.Move;
    const holding = spawn(world, "infantry", ENEMY_SEAT, { x: 16, y: 11 });
    world.store.order[holding] = Order.Hold;
    expect(snapshotOf(world).units).toEqual([
      { id: idle, defId: "infantry", x: 12, y: 10, activity: "idle" },
      { id: moving, defId: "scout-buggy", x: 14, y: 11, activity: "busy" },
      { id: holding, defId: "infantry", x: 16, y: 11, activity: "busy" },
    ]);
  });
});

describe("buildAiSnapshot production", () => {
  it("lists the structures being built with what is still owed", () => {
    const world = aiWorld();
    const power = addItem(world, { spent: 40 });
    addItem(world, { player: 0, cost: 999 });
    expect(snapshotOf(world).pendingStructures).toEqual([
      { id: power, defId: "power", remaining: 110 },
    ]);
  });

  it("lists the units being built, skipping items whose producer is gone", () => {
    const world = aiWorld();
    const unit = addItem(world, {
      producerId: ENEMY_YARD,
      producerGen: world.store.gen[ENEMY_YARD],
      index: unitIndex("infantry"),
      cost: 100,
      spent: 25,
    });
    addItem(world, { producerId: 9, index: unitIndex("infantry") });
    expect(snapshotOf(world).pendingUnits).toEqual([
      { id: unit, defId: "infantry", remaining: 75 },
    ]);
  });

  it("marks a finished structure ready, fully paid, with a placement site", () => {
    const world = aiWorld();
    const refinery = addItem(world, {
      index: structureIndex("refinery"),
      cost: 450,
      spent: 450,
      ready: true,
    });
    const snapshot = snapshotOf(world);
    expect(snapshot.readyStructures).toEqual([{ id: refinery, defId: "refinery" }]);
    expect(snapshot.pendingStructures).toEqual([{ id: refinery, defId: "refinery", remaining: 0 }]);
    expect(snapshot.placementSites).toEqual({ [refinery]: { x: 13, y: 5 } });
  });

  it("gives two ready structures separate sites", () => {
    const world = aiWorld();
    const power = addItem(world, { ready: true, spent: 150 });
    const refinery = addItem(world, {
      index: structureIndex("refinery"),
      cost: 450,
      spent: 450,
      ready: true,
    });
    expect(snapshotOf(world).placementSites).toEqual({
      [power]: { x: 13, y: 5 },
      [refinery]: { x: 15, y: 5 },
    });
  });

  it("keeps the whole footprint of the first site out of the second one", () => {
    const world = aiWorld();
    const refinery = addItem(world, {
      index: structureIndex("refinery"),
      cost: 450,
      spent: 450,
      ready: true,
    });
    const watch = addItem(world, { index: structureIndex("emplacement"), ready: true });
    expect(snapshotOf(world).placementSites).toEqual({
      [refinery]: { x: 13, y: 5 },
      [watch]: { x: 12, y: 7 },
    });
  });

  it("offers no site for a ready structure that fits nowhere", () => {
    const world = aiWorld();
    world.grid.slabs.fill(0);
    const power = addItem(world, { ready: true, spent: 150 });
    const snapshot = snapshotOf(world);
    expect(snapshot.readyStructures).toEqual([{ id: power, defId: "power" }]);
    expect(snapshot.placementSites).toEqual({});
  });
});

describe("buildAiSnapshot fog of war", () => {
  const fields = [
    { x: 5, y: 5 },
    { x: 18, y: 12 },
    { x: 22, y: 2 },
  ];

  it("keeps glint fields the seat has seen, visible or explored, in level order", () => {
    const world = aiWorld();
    const fog = new Fog(24, 16, 2);
    fog.update(ENEMY_SEAT, [{ x: 5, y: 5, radius: 2 }]);
    fog.update(ENEMY_SEAT, [{ x: 18, y: 12, radius: 2 }]);
    expect(snapshotOf(world, fog, fields).glintSites).toEqual([fields[0], fields[1]]);
  });

  it("keeps every glint field when no fog is installed", () => {
    expect(snapshotOf(aiWorld(), undefined, fields).glintSites).toEqual(fields);
  });

  it("lists enemy structures only while the seat sees them", () => {
    const world = aiWorld();
    const fog = new Fog(24, 16, 2);
    expect(snapshotOf(world, fog).visibleEnemyStructures).toEqual([]);
    fog.update(ENEMY_SEAT, [{ x: 3, y: 5, radius: 1 }]);
    expect(snapshotOf(world, fog).visibleEnemyStructures).toEqual([
      { id: PLAYER_YARD, defId: "yard", x: 3, y: 5 },
    ]);
    fog.update(ENEMY_SEAT, []);
    expect(snapshotOf(world, fog).visibleEnemyStructures).toEqual([]);
  });

  it("lists every enemy structure when no fog is installed, never neutral or own ones", () => {
    const world = aiWorld();
    spawn(world, "emplacement", NEUTRAL, { x: 20, y: 14 });
    spawn(world, "infantry", 0, { x: 3, y: 9 });
    expect(snapshotOf(world).visibleEnemyStructures).toEqual([
      { id: PLAYER_YARD, defId: "yard", x: 3, y: 5 },
    ]);
  });
});

function keepSlab(world: World, tiles: readonly { x: number; y: number }[]): void {
  world.grid.slabs.fill(0);
  for (const { x, y } of tiles) world.grid.setSlab(x, y, true);
}

const YARD_TILES = [13, 14, 15].flatMap((x) => [7, 8, 9].map((y) => ({ x, y })));
const SQUARE_AT_13_5 = [13, 14].flatMap((x) => [5, 6].map((y) => ({ x, y })));
const ISLAND = [20, 21].flatMap((x) => [14, 15].map((y) => ({ x, y })));

describe("buildAiSnapshot placement area", () => {
  it("never offers slab that is not joined to the seat's own structures", () => {
    const world = aiWorld();
    keepSlab(world, [...YARD_TILES, ...ISLAND]);
    addItem(world, { ready: true, spent: 150 });
    expect(snapshotOf(world).placementSites).toEqual({});
  });

  it("offers slab joined to the seat's own structures through other slab", () => {
    const world = aiWorld();
    keepSlab(world, [...YARD_TILES, ...SQUARE_AT_13_5]);
    const power = addItem(world, { ready: true, spent: 150 });
    expect(snapshotOf(world).placementSites).toEqual({ [power]: { x: 13, y: 5 } });
  });

  it("does not grow out of slab that only touches at a corner", () => {
    const world = aiWorld();
    keepSlab(world, [...YARD_TILES, ...[16, 17].flatMap((x) => [5, 6].map((y) => ({ x, y })))]);
    addItem(world, { ready: true, spent: 150 });
    expect(snapshotOf(world).placementSites).toEqual({});
  });

  it.each([
    ["left of", { x: 12, y: 7 }],
    ["right of", { x: 16, y: 7 }],
    ["above", { x: 14, y: 6 }],
    ["below", { x: 14, y: 10 }],
  ])("grows to a single tile %s the yard", (_side, tile) => {
    const world = aiWorld();
    keepSlab(world, [...YARD_TILES, tile]);
    const watch = addItem(world, { index: structureIndex("emplacement"), ready: true, spent: 200 });
    expect(snapshotOf(world).placementSites).toEqual({ [watch]: tile });
  });

  it("never builds on the other seat's slab when its own has no room left", () => {
    const world = aiWorld();
    const humanSlab = [2, 3, 4, 5, 6].flatMap((x) => [4, 5, 6, 7].map((y) => ({ x, y })));
    keepSlab(world, [...YARD_TILES, ...humanSlab]);
    addItem(world, { index: structureIndex("emplacement"), ready: true, spent: 200 });
    expect(snapshotOf(world).placementSites).toEqual({});
  });

  it("grows from every structure the seat owns, not only the first", () => {
    const world = aiWorld();
    spawn(world, "power", ENEMY_SEAT, { x: 18, y: 11 });
    const below = [18, 19].flatMap((x) => [11, 12, 13, 14].map((y) => ({ x, y })));
    keepSlab(world, [...YARD_TILES, ...below]);
    const power = addItem(world, { ready: true, spent: 150 });
    expect(snapshotOf(world).placementSites).toEqual({ [power]: { x: 18, y: 13 } });
  });

  it("measures distance from the first structure the seat owns", () => {
    const world = aiWorld();
    spawn(world, "power", ENEMY_SEAT, { x: 18, y: 11 });
    const power = addItem(world, { ready: true, spent: 150 });
    expect(snapshotOf(world).placementSites).toEqual({ [power]: { x: 13, y: 5 } });
  });

  it("offers only tiles the seat has seen", () => {
    const world = aiWorld();
    const fog = new Fog(24, 16, 2);
    fog.update(ENEMY_SEAT, [{ x: 14, y: 12, radius: 4 }]);
    const power = addItem(world, { ready: true, spent: 150 });
    expect(snapshotOf(world, fog).placementSites).toEqual({ [power]: { x: 13, y: 10 } });
    expect(snapshotOf(world).placementSites).toEqual({ [power]: { x: 13, y: 5 } });
  });

  it("offers nothing while every tile is hidden", () => {
    const world = aiWorld();
    addItem(world, { ready: true, spent: 150 });
    expect(snapshotOf(world, new Fog(24, 16, 2)).placementSites).toEqual({});
  });

  it("keeps looking after a ready structure that fits nowhere", () => {
    const world = aiWorld();
    keepSlab(world, [...YARD_TILES, ...SQUARE_AT_13_5]);
    addItem(world, { index: structureIndex("refinery"), cost: 450, spent: 450, ready: true });
    const power = addItem(world, { ready: true, spent: 150 });
    expect(snapshotOf(world).placementSites).toEqual({ [power]: { x: 13, y: 5 } });
  });
});

describe("buildAiSnapshot guards", () => {
  it("skips queue items whose definition index is unknown", () => {
    const world = aiWorld();
    addItem(world, { index: 999 });
    addItem(world, {
      index: 999,
      producerId: ENEMY_YARD,
      producerGen: world.store.gen[ENEMY_YARD],
    });
    const snapshot = snapshotOf(world);
    expect(snapshot.pendingStructures).toEqual([]);
    expect(snapshot.pendingUnits).toEqual([]);
  });

  it("refuses a seat the world does not have", () => {
    expect(() => buildAiSnapshot(viewOf(aiWorld()), 5)).toThrow("unknown player 5");
  });
});

function withCandidates(world: World, candidates: readonly string[], fog?: Fog): AiSnapshot {
  return buildAiSnapshot(viewOf(world, fog, [], candidates), ENEMY_SEAT);
}

describe("buildAiSnapshot structures with no room", () => {
  const candidates = ["power", "refinery", "emplacement", "phantom"];

  it("lists the candidates that fit nowhere on the joined slab", () => {
    const world = aiWorld();
    keepSlab(world, [...YARD_TILES, ...SQUARE_AT_13_5]);
    expect(withCandidates(world, candidates).unplaceableStructures).toEqual([
      "refinery",
      "phantom",
    ]);
  });

  it("lists nothing when every candidate fits", () => {
    expect(withCandidates(aiWorld(), ["power", "refinery"]).unplaceableStructures).toEqual([]);
  });

  it("keeps room for what is already being built, ready or not", () => {
    const world = aiWorld();
    keepSlab(world, [...YARD_TILES, ...SQUARE_AT_13_5]);
    addItem(world, { spent: 40 });
    expect(withCandidates(world, candidates).unplaceableStructures).toEqual([
      "power",
      "refinery",
      "emplacement",
      "phantom",
    ]);
  });

  it("does not let one candidate take room from the next", () => {
    const world = aiWorld();
    keepSlab(world, [...YARD_TILES, ...SQUARE_AT_13_5]);
    const names = ["power", "power", "emplacement"];
    expect(withCandidates(world, names).unplaceableStructures).toEqual([]);
  });

  it("counts slab the seat has not seen as no room", () => {
    const world = aiWorld();
    const hidden = withCandidates(world, ["power"], new Fog(24, 16, 2));
    expect(hidden.unplaceableStructures).toEqual(["power"]);
  });
});

describe("buildAiSnapshot placement area seeds", () => {
  it("is not grown from the seat's units, only from its structures", () => {
    const world = aiWorld();
    const wide = [20, 21, 22].flatMap((x) => [14, 15].map((y) => ({ x, y })));
    keepSlab(world, [...YARD_TILES, ...wide]);
    spawn(world, "infantry", ENEMY_SEAT, { x: 22, y: 15 });
    addItem(world, { ready: true, spent: 150 });
    expect(snapshotOf(world).placementSites).toEqual({});
  });

  it("offers slab the seat has explored but cannot see right now", () => {
    const world = aiWorld();
    const fog = new Fog(24, 16, 2);
    fog.update(ENEMY_SEAT, [{ x: 14, y: 8, radius: 6 }]);
    fog.update(ENEMY_SEAT, []);
    const power = addItem(world, { ready: true, spent: 150 });
    expect(snapshotOf(world, fog).placementSites).toEqual({ [power]: { x: 13, y: 5 } });
  });

  it("copes with a structure on the edge of the map", () => {
    const world = aiWorld();
    const corner = [22, 23].flatMap((x) => [14, 15].map((y) => ({ x, y })));
    keepSlab(world, [...YARD_TILES, ...corner]);
    spawn(world, "emplacement", ENEMY_SEAT, { x: 23, y: 15 });
    const watch = addItem(world, { index: structureIndex("emplacement"), ready: true, spent: 200 });
    expect(snapshotOf(world).placementSites).toEqual({ [watch]: { x: 22, y: 14 } });
  });
});

describe("buildAiSnapshot placement area at the map edge", () => {
  it.each([
    ["left edge, slab on the far side of the previous row", { x: 0, y: 5 }, { x: 23, y: 4 }],
    ["right edge, slab on the far side of the next row", { x: 23, y: 5 }, { x: 0, y: 6 }],
  ])("does not wrap around a row: %s", (_label, base, across) => {
    const world = aiWorld();
    keepSlab(world, [...YARD_TILES, base, across]);
    spawn(world, "emplacement", ENEMY_SEAT, base);
    addItem(world, { index: structureIndex("emplacement"), ready: true, spent: 200 });
    expect(snapshotOf(world).placementSites).toEqual({});
  });

  it("offers only the ready structures a site, not the ones still being built", () => {
    const world = aiWorld();
    addItem(world, { spent: 40 });
    expect(snapshotOf(world).placementSites).toEqual({});
  });
});
