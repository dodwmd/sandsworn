import type { DefLookup } from "./defs";
import { flierLookup, isGroundBody, type FlierLookup } from "./fliers";
import { entityFootprint, footprintTiles, type Footprint } from "./footprints";
import { Stepping } from "./orderState";
import type { World } from "./world";

export interface BodyView {
  readonly isFlier: FlierLookup;
  sizeOf(id: number): Footprint;
}

function addStepTarget(world: World, id: number, tiles: Set<number>): void {
  if (world.store.stepping[id] === Stepping.Idle) return;
  const { x, y } = world.paths.next(id);
  if (world.grid.inBounds(x, y)) tiles.add(world.grid.idx(x, y));
}

export function groundTiles(world: World, view: BodyView): Set<number> {
  const { store, grid } = world;
  const tiles = new Set<number>();
  for (const id of store.alive()) {
    if (!isGroundBody(store, view.isFlier, id)) continue;
    for (const { x, y } of footprintTiles(grid, store, id, view.sizeOf(id))) {
      tiles.add(grid.idx(x, y));
    }
    addStepTarget(world, id, tiles);
  }
  return tiles;
}

export function occupiedTiles(world: World, defs: DefLookup): Set<number> {
  return groundTiles(world, {
    isFlier: flierLookup(defs),
    sizeOf: (id) => entityFootprint(defs, world.store, id),
  });
}
