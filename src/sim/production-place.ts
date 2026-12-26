import type { RejectReason } from "./commands";
import { EntityKind } from "./defs";
import { occupiedTiles } from "./occupancy";
import { canPlaceStructure } from "./placement";
import type { ProductionContext } from "./production-context";
import { refundOrphans } from "./production-queue";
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
  refundOrphans(ctx);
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
  if (!fit.ok) return "invalidTile";
  const id = spawnEntity(ctx.world, {
    def: entry.index,
    kind: EntityKind.structure,
    owner: player.id,
    ...tile,
    hp: items[position].hp,
  });
  ctx.world.production.rally.delete(id);
  items.splice(position, 1);
  return null;
}
