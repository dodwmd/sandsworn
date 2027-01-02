import { describe, expect, it } from "vitest";
import { findPlacementSite } from "../../src/sim/enemy/enemyAiSites";
import { occupiedTiles } from "../../src/sim/occupancy";
import type { World } from "../../src/sim/world";
import { aiWorld, defs } from "./support/enemyAiFixture";

const YARD = { x: 13, y: 7 };
const SQUARE = { w: 2, h: 2 };
const anywhere = (): boolean => true;
const ONE_TILE = { w: 1, h: 1 };

function availableTiles(world: World): Set<number> {
  const occupied = occupiedTiles(world, defs);
  const open = new Set<number>();
  for (let index = 0; index < world.grid.slabs.length; index++) {
    if (world.grid.slabs[index] === 1 && !occupied.has(index)) open.add(index);
  }
  return open;
}

function setup(): { world: World; open: Set<number> } {
  const world = aiWorld();
  return { world, open: availableTiles(world) };
}

function tilesOf(world: World, at: { x: number; y: number }, size: typeof SQUARE): number[] {
  const tiles: number[] = [];
  for (let y = at.y; y < at.y + size.h; y++) {
    for (let x = at.x; x < at.x + size.w; x++) tiles.push(world.grid.idx(x, y));
  }
  return tiles;
}

describe("findPlacementSite", () => {
  it("picks the open spot nearest the reference, first in row order on a tie", () => {
    const { world, open } = setup();
    expect(findPlacementSite(world, { open, accepts: anywhere }, SQUARE, YARD)).toEqual({
      x: 13,
      y: 5,
    });
  });

  it("skips tiles that are no longer open, so a second site is a different one", () => {
    const { world, open } = setup();
    for (const tile of tilesOf(world, { x: 13, y: 5 }, SQUARE)) open.delete(tile);
    expect(findPlacementSite(world, { open, accepts: anywhere }, SQUARE, YARD)).toEqual({
      x: 11,
      y: 7,
    });
  });

  it("offers only open tiles, however near a closed slab tile is", () => {
    const { world, open } = setup();
    for (const index of [...open]) if (index < world.grid.idx(0, 10)) open.delete(index);
    expect(findPlacementSite(world, { open, accepts: anywhere }, SQUARE, YARD)).toEqual({
      x: 13,
      y: 10,
    });
  });

  it("uses a single open tile when the footprint is one tile", () => {
    const { world, open } = setup();
    expect(findPlacementSite(world, { open, accepts: anywhere }, ONE_TILE, { x: 2, y: 4 })).toEqual(
      { x: 2, y: 4 },
    );
  });

  it("returns nothing when no open run can hold the footprint", () => {
    const { world, open } = setup();
    expect(
      findPlacementSite(world, { open, accepts: anywhere }, { w: 11, h: 1 }, YARD),
    ).toBeUndefined();
  });

  it("returns nothing when no tile is open", () => {
    const { world } = setup();
    expect(
      findPlacementSite(world, { open: new Set(), accepts: anywhere }, ONE_TILE, YARD),
    ).toBeUndefined();
  });

  it("never offers a tile off the slab, even when the reference is off it", () => {
    const { world, open } = setup();
    expect(
      findPlacementSite(world, { open, accepts: anywhere }, ONE_TILE, { x: 23, y: 15 }),
    ).toEqual({
      x: 19,
      y: 12,
    });
  });

  it("considers the last row and column of the map", () => {
    const world = aiWorld();
    world.grid.setSlab(23, 15, true);
    const open = availableTiles(world);
    expect(
      findPlacementSite(world, { open, accepts: anywhere }, ONE_TILE, { x: 23, y: 15 }),
    ).toEqual({
      x: 23,
      y: 15,
    });
  });
});
