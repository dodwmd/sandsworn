import type { DefLookup } from "./defs";
import { entityFootprint, footprintTiles } from "./footprints";
import type { World } from "./world";

export function occupiedTiles(world: World, defs: DefLookup): Set<number> {
  const { store, grid } = world;
  const tiles = new Set<number>();
  for (const id of store.alive()) {
    if (store.carriedBy[id] >= 0 || defs.unitAt(store.def[id])?.class === "air") continue;
    for (const { x, y } of footprintTiles(grid, store, id, entityFootprint(defs, store, id))) {
      tiles.add(grid.idx(x, y));
    }
  }
  return tiles;
}
