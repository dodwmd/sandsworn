import { describe, expect, it } from "vitest";
import { findPlacementSite } from "../../src/sim/enemyAiSites";
import { occupiedTiles } from "../../src/sim/occupancy";
import type { World } from "../../src/sim/world";
import { aiWorld, defs } from "./support/enemyAiFixture";

const YARD = { x: 13, y: 7 };
const SQUARE = { w: 2, h: 2 };
const ONE_TILE = { w: 1, h: 1 };

function setup(): { world: World; taken: Set<number> } {
  const world = aiWorld();
  return { world, taken: occupiedTiles(world, defs) };
}

function tilesOf(world: World, at: { x: number; y: number }, size: typeof SQUARE): number[] {
  const tiles: number[] = [];
  for (let y = at.y; y < at.y + size.h; y++) {
    for (let x = at.x; x < at.x + size.w; x++) tiles.push(world.grid.idx(x, y));
  }
  return tiles;
}

describe("findPlacementSite", () => {
  it("picks the slab spot nearest the reference, first in row order on a tie", () => {
    const { world, taken } = setup();
    expect(findPlacementSite(world, taken, SQUARE, YARD)).toEqual({ x: 13, y: 5 });
  });

  it("skips tiles already taken, so a second site is a different one", () => {
    const { world, taken } = setup();
    for (const tile of tilesOf(world, { x: 13, y: 5 }, SQUARE)) taken.add(tile);
    expect(findPlacementSite(world, taken, SQUARE, YARD)).toEqual({ x: 11, y: 7 });
  });

  it("finds the nearest fit anywhere on the map, not only near the reference", () => {
    const { world, taken } = setup();
    expect(findPlacementSite(world, taken, SQUARE, { x: 0, y: 0 })).toEqual({ x: 10, y: 5 });
  });

  it("uses a single free slab tile when the footprint is one tile", () => {
    const { world, taken } = setup();
    expect(findPlacementSite(world, taken, ONE_TILE, { x: 2, y: 4 })).toEqual({ x: 2, y: 4 });
  });

  it("returns nothing when no slab can hold the footprint", () => {
    const { world, taken } = setup();
    expect(findPlacementSite(world, taken, { w: 11, h: 1 }, YARD)).toBeUndefined();
  });

  it("returns nothing when every tile is taken", () => {
    const { world } = setup();
    const every = new Set(
      Array.from({ length: world.grid.width * world.grid.height }, (_, i) => i),
    );
    expect(findPlacementSite(world, every, ONE_TILE, YARD)).toBeUndefined();
  });

  it("considers the last row and column of the map", () => {
    const { world, taken } = setup();
    world.grid.setSlab(23, 15, true);
    expect(findPlacementSite(world, taken, ONE_TILE, { x: 23, y: 15 })).toEqual({ x: 23, y: 15 });
  });

  it("never offers a tile off the slab, even when the reference is off it", () => {
    const { world, taken } = setup();
    expect(findPlacementSite(world, taken, ONE_TILE, { x: 23, y: 15 })).toEqual({ x: 19, y: 12 });
  });
});
