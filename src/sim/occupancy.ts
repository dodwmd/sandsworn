import { EntityKind, type DefLookup } from "./defs";
import { toInt } from "./fixed";
import type { World } from "./world";

const UNIT_FOOTPRINT = { w: 1, h: 1 };
const NO_FOOTPRINT = { w: 0, h: 0 };

function footprintOf(world: World, defs: DefLookup, id: number): { w: number; h: number } {
  const { store } = world;
  if (store.kind[id] !== EntityKind.structure) return UNIT_FOOTPRINT;
  return defs.structureAt(store.def[id])?.footprint ?? NO_FOOTPRINT;
}

function addEntityTiles(
  world: World,
  tiles: Set<number>,
  id: number,
  size: { w: number; h: number },
): void {
  const { store, grid } = world;
  for (let dy = 0; dy < size.h; dy++) {
    for (let dx = 0; dx < size.w; dx++) {
      const x = toInt(store.x[id]) + dx;
      const y = toInt(store.y[id]) + dy;
      if (grid.inBounds(x, y)) tiles.add(grid.idx(x, y));
    }
  }
}

export function occupiedTiles(world: World, defs: DefLookup): Set<number> {
  const tiles = new Set<number>();
  for (const id of world.store.alive()) {
    addEntityTiles(world, tiles, id, footprintOf(world, defs, id));
  }
  return tiles;
}
