import { EntityKind, type DefLookup } from "./defs";
import { entityFootprint, footprintTiles } from "./footprints";
import type { Grid } from "./terrain";
import type { World } from "./world";

export interface Scene {
  readonly world: World;
  readonly defs: DefLookup;
}

export function structureTiles(
  { world, defs }: Scene,
  isWanted: (owner: number) => boolean,
): number[] {
  const { store, grid } = world;
  return [...store.alive()]
    .filter((id) => store.kind[id] === EntityKind.structure && isWanted(store.owner[id]))
    .flatMap((id) =>
      footprintTiles(grid, store, id, entityFootprint(defs, store, id)).map((tile) =>
        grid.idx(tile.x, tile.y),
      ),
    );
}

export function neighbours({ world }: Scene, index: number): number[] {
  return gridNeighbours(world.grid, index);
}

export function gridNeighbours(grid: Grid, index: number): number[] {
  const x = index % grid.width;
  const y = Math.floor(index / grid.width);
  return [
    [x - 1, y],
    [x + 1, y],
    [x, y - 1],
    [x, y + 1],
  ].flatMap(([nx, ny]) => (grid.inBounds(nx, ny) ? [grid.idx(nx, ny)] : []));
}
