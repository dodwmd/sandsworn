import { EntityKind } from "./defs";
import { toInt } from "./fixed";
import { entityFootprint, type Footprint } from "./footprints";
import type { Point } from "./pathfinding";
import type { Scene } from "./structureGrid";
import type { Grid } from "./terrain";

export interface BoardStructure {
  readonly defId: string;
  readonly owner: number;
  readonly origin: Point;
  readonly size: Footprint;
}

export interface DockBoard {
  readonly grid: Grid;
  readonly structures: readonly BoardStructure[];
  isRefinery(defId: string): boolean;
}

function structureOf({ world, defs }: Scene, id: number): BoardStructure[] {
  const { store } = world;
  const def = store.kind[id] === EntityKind.structure ? defs.structureAt(store.def[id]) : undefined;
  if (!def) return [];
  const origin = { x: toInt(store.x[id]), y: toInt(store.y[id]) };
  return [
    { defId: def.id, owner: store.owner[id], origin, size: entityFootprint(defs, store, id) },
  ];
}

export function dockBoardOf(scene: Scene): DockBoard {
  const { world, defs } = scene;
  return {
    grid: world.grid,
    structures: [...world.store.alive()].flatMap((id) => structureOf(scene, id)),
    isRefinery: (defId) => defs.structure(defId)?.def.function === "refinery",
  };
}
