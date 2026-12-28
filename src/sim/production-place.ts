import type { RejectReason } from "./commands";
import { Clearance } from "./enemyAiClearance";
import type { AiView } from "./enemyAiView";
import type { ProductionContext } from "./production-context";
import { STRUCTURE_QUEUE } from "./production-state";
import { trySpawnStructure } from "./structureSpawn";
import type { Player } from "./world";

type StructureEntry = NonNullable<ReturnType<ProductionContext["defs"]["structure"]>>;

function keepsRefineryDocksOpen(
  ctx: ProductionContext,
  player: Player,
  entry: StructureEntry,
  tile: { x: number; y: number },
): boolean {
  const view: AiView = {
    world: ctx.world,
    defs: ctx.defs,
    fog: undefined,
    glintFields: [],
    candidates: [],
  };
  const space = new Clearance(view, player.id).spaceFor(entry.def.id, entry.def.footprint);
  return space.accepts(tile);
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
  if (!keepsRefineryDocksOpen(ctx, player, entry, tile)) return "invalidTile";
  const spawn = { entry, tile, owner: player.id, hp: items[position].hp };
  if (!trySpawnStructure(ctx.world, ctx.defs, spawn).ok) return "invalidTile";
  items.splice(position, 1);
  return null;
}
