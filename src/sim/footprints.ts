import { EntityKind, type DefLookup, type DefTables } from "./defs";
import { toInt } from "./fixed";
import type { Point } from "./pathfinding";
import type { EntityStore } from "./entities";
import type { Grid } from "./terrain";
import type { World } from "./world";

export interface Footprint {
  readonly w: number;
  readonly h: number;
}

const UNIT_FOOTPRINT: Footprint = { w: 1, h: 1 };

export function structureFootprint(defs: DefLookup, index: number): Footprint {
  const structure = defs.structureAt(index);
  if (!structure) throw new RangeError(`no structure def at index ${String(index)}`);
  return structure.footprint;
}

export function entityFootprint(defs: DefLookup, store: EntityStore, id: number): Footprint {
  if (store.kind[id] !== EntityKind.structure) return UNIT_FOOTPRINT;
  const structure = defs.structureAt(store.def[id]);
  if (!structure) throw new RangeError("structure entity has no structure def");
  return structure.footprint;
}

export function footprintTable(
  tables: Pick<DefTables, "structures">,
  defs: DefLookup,
): readonly Footprint[] {
  return Array.from({ length: tables.structures.size }, (_, index) =>
    structureFootprint(defs, index),
  );
}

export function footprintAt(table: readonly Footprint[], def: number): Footprint {
  if (!Number.isInteger(def) || def < 0 || def >= table.length) {
    throw new RangeError(`no footprint entry for def ${String(def)}`);
  }
  return table[def];
}

export function tableFootprint(
  store: EntityStore,
  table: readonly Footprint[],
  id: number,
): Footprint {
  return store.kind[id] === EntityKind.structure
    ? footprintAt(table, store.def[id])
    : UNIT_FOOTPRINT;
}

export function tilesOfEntity(world: World, table: readonly Footprint[], id: number): Point[] {
  const { store, grid } = world;
  return footprintTiles(grid, store, id, tableFootprint(store, table, id));
}

export function footprintTiles(
  grid: Grid,
  store: Pick<EntityStore, "x" | "y">,
  id: number,
  size: Footprint,
): Point[] {
  const tiles: Point[] = [];
  for (let dy = 0; dy < size.h; dy++) {
    for (let dx = 0; dx < size.w; dx++) {
      const x = toInt(store.x[id]) + dx;
      const y = toInt(store.y[id]) + dy;
      if (grid.inBounds(x, y)) tiles.push({ x, y });
    }
  }
  return tiles;
}
