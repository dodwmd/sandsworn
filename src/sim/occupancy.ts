import type { DefLookup } from "./defs";
import { flierLookup, isGroundBody } from "./fliers";
import { entityFootprint, footprintTiles } from "./footprints";
import type { World } from "./world";

export function occupiedTiles(world: World, defs: DefLookup): Set<number> {
  const { store, grid } = world;
  const tiles = new Set<number>();
  const isFlier = flierLookup(defs);
  for (const id of store.alive()) {
    if (!isGroundBody(store, isFlier, id)) continue;
    for (const { x, y } of footprintTiles(grid, store, id, entityFootprint(defs, store, id))) {
      tiles.add(grid.idx(x, y));
    }
  }
  return tiles;
}
