import { HIDDEN } from "../../shared/fogState";
import { neighbours, structureTiles } from "../structureGrid";
import { occupiedTiles } from "../occupancy";
import type { AiView } from "./enemyAiView";

function isUsable(view: AiView, player: number, index: number): boolean {
  const { grid } = view.world;
  const x = index % grid.width;
  const y = Math.floor(index / grid.width);
  return grid.slab(x, y) && view.fog?.stateAt(player, x, y) !== HIDDEN;
}

/**
 * Tiles of the seat's own structures plus the slab joined (edge to edge) to them through slab
 * the seat has seen.
 */
export function joinedSlab(view: AiView, player: number): Set<number> {
  const reached = new Set(structureTiles(view, (owner) => owner === player));
  const frontier = [...reached];
  for (const index of frontier) {
    for (const next of neighbours(view, index)) {
      if (reached.has(next) || !isUsable(view, player, next)) continue;
      reached.add(next);
      frontier.push(next);
    }
  }
  return reached;
}

/** Free slab tiles the seat may build on: its joined slab minus what bodies stand on. */
export function placementArea(view: AiView, joined: ReadonlySet<number>): Set<number> {
  const occupied = occupiedTiles(view.world, view.defs);
  return new Set([...joined].filter((index) => !occupied.has(index)));
}
