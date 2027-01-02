import type { AiSnapshot } from "../../src/ai/types";
import { describe, expect, it } from "vitest";
import { Fog } from "../../src/sim/fog";
import type { World } from "../../src/sim/world";
import { ENEMY_SEAT, aiWorld } from "./support/enemyAiFixture";
import {
  ISLAND,
  SLAB_COST,
  YARD_TILES,
  addItem,
  keepSlab,
  snapshotOf,
  spawn,
  structureIndex,
  withCandidates,
} from "./support/enemyAiSnapshotKit";

const FACTORY = ["factory"];
const WIDTH = 24;
const HEIGHT = 16;

function yardOnly(): World {
  const world = aiWorld();
  keepSlab(world, YARD_TILES);
  return world;
}

function rockOnly(world: World, tiles: readonly { x: number; y: number }[]): void {
  for (let y = 0; y < HEIGHT; y++)
    for (let x = 0; x < WIDTH; x++) world.grid.setTerrain(x, y, "sand");
  for (const { x, y } of tiles) world.grid.setTerrain(x, y, "rock");
}

function sitesFor(
  world: World,
  candidates: readonly string[] = FACTORY,
  fog?: Fog,
): AiSnapshot["slabSites"] {
  return withCandidates(world, candidates, fog).slabSites;
}

describe("buildAiSnapshot slab sites", () => {
  it("states the slab price from the rules", () => {
    expect(snapshotOf(yardOnly()).slabCost).toBe(SLAB_COST);
  });

  it("offers the tile that starts the closest free block big enough for the structure", () => {
    expect(sitesFor(yardOnly())).toEqual({ factory: { x: 13, y: 6 } });
  });

  it("offers nothing for a structure that already has a site", () => {
    const world = aiWorld();
    keepSlab(world, [...YARD_TILES, ...[13, 14].flatMap((x) => [5, 6].map((y) => ({ x, y })))]);
    expect(sitesFor(world, ["power"])).toEqual({});
  });

  it("offers a tile for every candidate that has none", () => {
    const sites = sitesFor(yardOnly(), ["barracks", "factory"]);
    expect(Object.keys(sites)).toEqual(["barracks", "factory"]);
  });

  it("offers a tile that keeps growing toward the same block as the slab goes down", () => {
    const world = aiWorld();
    keepSlab(world, [...YARD_TILES, { x: 13, y: 6 }]);
    expect(sitesFor(world)).toEqual({ factory: { x: 13, y: 5 } });
  });

  it("never offers sand", () => {
    const world = yardOnly();
    world.grid.setTerrain(13, 6, "sand");
    expect(sitesFor(world)).toEqual({ factory: { x: 14, y: 6 } });
  });

  it("never offers glint", () => {
    const world = yardOnly();
    world.grid.setTerrain(13, 6, "sand");
    world.grid.setTerrain(14, 6, "glint");
    expect(sitesFor(world)).toEqual({ factory: { x: 15, y: 6 } });
  });

  it("never plans a block over a tile a unit stands on", () => {
    const world = yardOnly();
    spawn(world, "infantry", ENEMY_SEAT, { x: 13, y: 6 });
    expect(sitesFor(world)).toEqual({ factory: { x: 14, y: 6 } });
  });

  it("never plans a block over slab that is not joined to the seat's own", () => {
    const world = aiWorld();
    const stray = [13, 14, 15].map((x) => ({ x, y: 5 }));
    keepSlab(world, [...YARD_TILES, ...stray, ...ISLAND]);
    expect(sitesFor(world)).toEqual({ factory: { x: 12, y: 7 } });
  });

  it("never offers a tile the seat has not seen", () => {
    const world = yardOnly();
    const fog = new Fog(WIDTH, HEIGHT, 2);
    fog.update(ENEMY_SEAT, [{ x: 14, y: 5, radius: 3 }]);
    expect(sitesFor(world, FACTORY, fog)).toEqual({ factory: { x: 13, y: 6 } });
    fog.update(ENEMY_SEAT, [{ x: 20, y: 14, radius: 2 }]);
    expect(sitesFor(world, FACTORY, fog)).toEqual({});
  });

  it("offers nothing while every tile is hidden", () => {
    expect(sitesFor(yardOnly(), FACTORY, new Fog(WIDTH, HEIGHT, 2))).toEqual({});
  });

  it("counts a neighbour slab the seat cannot see as no way to join", () => {
    const world = yardOnly();
    const fog = new Fog(WIDTH, HEIGHT, 2);
    fog.update(ENEMY_SEAT, [{ x: 14, y: 12, radius: 3 }]);
    expect(sitesFor(world, FACTORY, fog)).toEqual({ factory: { x: 14, y: 10 } });
  });

  it("never joins itself to slab that is not joined to its own base", () => {
    const world = aiWorld();
    const stray = [5, 6].map((y) => ({ x: 18, y }));
    const beside = [19, 20, 21].flatMap((x) => [5, 6].map((y) => ({ x, y })));
    rockOnly(world, [...YARD_TILES, ...stray, ...beside]);
    keepSlab(world, [...YARD_TILES, ...stray]);
    expect(sitesFor(world)).toEqual({});
  });

  it("prefers a block it can join to a nearer one it could not reach", () => {
    const world = yardOnly();
    for (const x of [13, 14, 15]) world.grid.setTerrain(x, 6, "sand");
    expect(sitesFor(world)).toEqual({ factory: { x: 12, y: 7 } });
  });

  it("never plans a block with a tile the seat cannot see, even beside slab it can", () => {
    const fog = new Fog(WIDTH, HEIGHT, 2);
    fog.update(ENEMY_SEAT, [{ x: 14, y: 6, radius: 1 }]);
    expect(sitesFor(yardOnly(), FACTORY, fog)).toEqual({});
  });

  it("offers nothing when the only rock left would shut in a refinery", () => {
    const world = aiWorld();
    const rock = [{ x: 21, y: 7 }];
    const box = [14, 15, 16, 17, 18, 19, 20].flatMap((x) =>
      [5, 6, 7, 8, 9, 10].map((y) => ({ x, y })),
    );
    rockOnly(world, [...box, ...YARD_TILES, ...rock]);
    spawn(world, "refinery", ENEMY_SEAT, { x: 16, y: 7 });
    keepSlab(world, [...box, ...YARD_TILES]);
    const walled = box.filter(
      ({ x, y }) => !(x >= 16 && x <= 18 && y >= 7 && y <= 8) && !(x >= 19 && y === 7),
    );
    const plugs = [
      { x: 21, y: 6 },
      { x: 21, y: 8 },
      { x: 22, y: 7 },
    ];
    for (const tile of [...walled, ...plugs]) spawn(world, "emplacement", ENEMY_SEAT, tile);
    addItem(world, { index: structureIndex("emplacement"), ready: true, spent: 200 });
    expect(sitesFor(world, ["emplacement"])).toEqual({});
  });

  it("offers a single tile for a one-tile structure next to its slab", () => {
    expect(sitesFor(yardOnly(), ["emplacement"])).toEqual({ emplacement: { x: 13, y: 6 } });
  });
});
