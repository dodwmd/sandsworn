import { EntityKind, type DefLookup } from "./defs";
import { fromInt } from "./fixed";
import { occupiedTiles } from "./occupancy";
import { canPlaceStructure, type StructureResult } from "./placement";
import { spawnEntity, type World } from "./world";

type StructureEntry = NonNullable<ReturnType<DefLookup["structure"]>>;

export interface StructureSpawn {
  readonly entry: StructureEntry;
  readonly tile: { readonly x: number; readonly y: number };
  readonly owner: number;
  readonly hp: number;
}

export type SpawnResult =
  | { readonly ok: true }
  | { readonly ok: false; readonly reason: "noRoom"; readonly tiles: readonly number[] }
  | Exclude<StructureResult, { readonly ok: true }>;

export function trySpawnStructure(
  world: World,
  defs: DefLookup,
  { entry, tile, owner, hp }: StructureSpawn,
): SpawnResult {
  const occupied = occupiedTiles(world, defs);
  const fit = canPlaceStructure(world.grid, { ...tile, ...entry.def.footprint }, (index) =>
    occupied.has(index),
  );
  if (!fit.ok) return fit;
  if (!world.store.hasRoom()) return { ok: false, reason: "noRoom", tiles: [] };
  spawnEntity(world, {
    def: entry.index,
    kind: EntityKind.structure,
    owner,
    x: fromInt(tile.x),
    y: fromInt(tile.y),
    hp,
  });
  return { ok: true };
}
