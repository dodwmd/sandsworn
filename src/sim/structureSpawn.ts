import { EntityKind, type DefLookup } from "./defs";
import { fromInt } from "./fixed";
import { occupiedTiles } from "./occupancy";
import { canPlaceStructure, type StructureResult } from "./placement";
import { spawnEntity, type Player, type World } from "./world";

type StructureEntry = NonNullable<ReturnType<DefLookup["structure"]>>;

export interface StructureSpawn {
  readonly entry: StructureEntry;
  readonly tile: { readonly x: number; readonly y: number };
  readonly owner: number;
  readonly hp: number;
}

type Rejected = Exclude<StructureResult, { readonly ok: true }>;

export type SpawnResult =
  { readonly ok: true } | { readonly ok: false; readonly reason: Rejected["reason"] | "noRoom" };

export function structureFit(
  world: World,
  defs: DefLookup,
  { entry, tile }: Pick<StructureSpawn, "entry" | "tile">,
): StructureResult {
  const occupied = occupiedTiles(world, defs);
  return canPlaceStructure(world.grid, { ...tile, ...entry.def.footprint }, (index) =>
    occupied.has(index),
  );
}

export function trySpawnStructure(
  world: World,
  defs: DefLookup,
  spawn: StructureSpawn,
): SpawnResult {
  const { entry, tile, owner, hp } = spawn;
  const fit = structureFit(world, defs, spawn);
  if (!fit.ok) return { ok: false, reason: fit.reason };
  if (!world.store.hasRoom()) return { ok: false, reason: "noRoom" };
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

export function spawnSeatStructure(
  world: World,
  defs: DefLookup,
  seat: Player,
  { entry, tile }: Pick<StructureSpawn, "entry" | "tile">,
): void {
  const spawn = { entry, tile, owner: seat.id, hp: entry.def.hp };
  const result = trySpawnStructure(world, defs, spawn);
  if (!result.ok) {
    const where = `${String(tile.x)},${String(tile.y)}`;
    throw new Error(
      `${entry.def.id} of '${seat.factionId}' cannot be placed at ${where} (${result.reason})`,
    );
  }
}
