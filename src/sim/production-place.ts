import type { RejectReason } from "./commands";
import { judgePlacement } from "./placementJudge";
import type { ProductionContext } from "./production-context";
import { STRUCTURE_QUEUE } from "./production-state";
import { placementBoardOf } from "./sceneBoard";
import { trySpawnStructure, type StructureSpawn } from "./structureSpawn";
import type { Player } from "./world";

function refusalFor(ctx: ProductionContext, spawn: StructureSpawn): RejectReason | null {
  const { entry, tile, owner } = spawn;
  const site = { defId: entry.def.id, owner, origin: tile, size: entry.def.footprint };
  return judgePlacement(placementBoardOf(ctx), site).reason;
}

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
  const spawn = { entry, tile, owner: player.id, hp: items[position].hp };
  const refusal = refusalFor(ctx, spawn);
  if (refusal) return refusal;
  if (!trySpawnStructure(ctx.world, ctx.defs, spawn).ok) return "invalidTile";
  items.splice(position, 1);
  return null;
}
