import type { RejectReason } from "./commands";
import { EntityKind } from "./defs";
import { fromInt } from "./fixed";
import { occupiedTiles } from "./occupancy";
import { canPlaceStructure } from "./placement";
import type { ProductionContext } from "./production-context";
import { STRUCTURE_QUEUE } from "./production-state";
import { spawnEntity, type Player } from "./world";

export function placeStructure(
  ctx: ProductionContext,
  player: Player,
  structureId: string,
  tile: { x: number; y: number },
): RejectReason | null {
  const entry = ctx.defs.structure(structureId);
  if (!entry) return "unknownDefinition";
  const { items } = ctx.world.production;
  const position = items.findIndex(
    (item) =>
      item.player === player.id &&
      item.producerId === STRUCTURE_QUEUE &&
      item.index === entry.index &&
      item.ready,
  );
  if (position < 0) return "notReady";
  const occupied = occupiedTiles(ctx.world, ctx.defs);
  const fit = canPlaceStructure(ctx.world.grid, { ...tile, ...entry.def.footprint }, (index) =>
    occupied.has(index),
  );
  if (!fit.ok || !ctx.world.store.hasRoom()) return "invalidTile";
  spawnEntity(ctx.world, {
    def: entry.index,
    kind: EntityKind.structure,
    owner: player.id,
    x: fromInt(tile.x),
    y: fromInt(tile.y),
    hp: items[position].hp,
  });
  items.splice(position, 1);
  return null;
}
