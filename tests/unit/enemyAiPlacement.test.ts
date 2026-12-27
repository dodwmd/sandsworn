import { describe, expect, it } from "vitest";
import { Fog } from "../../src/sim/fog";
import { aiWorld, ENEMY_SEAT } from "./support/enemyAiFixture";
import {
  ISLAND,
  SQUARE_AT_13_5,
  YARD_TILES,
  addItem,
  keepSlab,
  snapshotOf,
  spawn,
  structureIndex,
  withCandidates,
} from "./support/enemyAiSnapshotKit";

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
