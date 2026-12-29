import type { RejectReason } from "./commands";
import { DockRing } from "./dockRing";
import type { ProductionContext } from "./production-context";
import { STRUCTURE_QUEUE } from "./production-state";
import { trySpawnStructure } from "./structureSpawn";
import type { Player } from "./world";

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
  if (!new DockRing(ctx, player.id).keepsDocksOpen(structureId, tile, entry.def.footprint)) {
    return "blocksRefineryDock";
  }
  const spawn = { entry, tile, owner: player.id, hp: items[position].hp };
  if (!trySpawnStructure(ctx.world, ctx.defs, spawn).ok) return "invalidTile";
  items.splice(position, 1);
  return null;
}
