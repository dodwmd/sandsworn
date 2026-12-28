import { HIDDEN } from "../shared/fogState";
import { EntityKind } from "./defs";
import { entityFootprint, footprintTiles } from "./footprints";
import { occupiedTiles } from "./occupancy";
import type { AiView } from "./enemyAiView";

export function structureTiles(
  { world, defs }: AiView,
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

export function neighbours(view: AiView, index: number): number[] {
  const { grid } = view.world;
  const x = index % grid.width;
  const y = Math.floor(index / grid.width);
  return [
    [x - 1, y],
    [x + 1, y],
    [x, y - 1],
    [x, y + 1],
  ].flatMap(([nx, ny]) => (grid.inBounds(nx, ny) ? [grid.idx(nx, ny)] : []));
}

function isUsable(view: AiView, player: number, index: number): boolean {
  const { grid } = view.world;
  const x = index % grid.width;
  const y = Math.floor(index / grid.width);
  return grid.slab(x, y) && view.fog?.stateAt(player, x, y) !== HIDDEN;
}

/**
 * Free slab tiles the seat may build on: slab joined (edge to edge) to a tile of one of
 * its own structures through slab the seat has seen.
 */
export function placementArea(view: AiView, player: number): Set<number> {
  const reached = new Set(structureTiles(view, (owner) => owner === player));
  const frontier = [...reached];
  for (const index of frontier) {
    for (const next of neighbours(view, index)) {
      if (reached.has(next) || !isUsable(view, player, next)) continue;
      reached.add(next);
      frontier.push(next);
    }
  }
  const occupied = occupiedTiles(view.world, view.defs);
  return new Set([...reached].filter((index) => !occupied.has(index)));
}
