import { HIDDEN } from "../shared/fogState";
import { neighbours, structureTiles } from "./structureGrid";
import { occupiedTiles } from "./occupancy";
import type { AiView } from "./enemyAiView";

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
