import type { RejectReason } from "./commands";
import type { ProductionContext } from "./production-context";
import { credit } from "./production-math";
import { structureCounts } from "./structureCounts";
import { despawnEntity, siteOf, type Player } from "./world";

const PERCENT = 100;

export function sellStructure(
  ctx: ProductionContext,
  player: Player,
  structureId: number,
): RejectReason | null {
  const { world, defs, rules } = ctx;
  const { store } = world;
  const def = defs.structureAt(store.def[structureId]);
  if (!def) return "invalidTarget";
  if (structureCounts(world)[player.id] <= 1) return "lastStructure";
  const site = siteOf(world, structureId);
  const before = player.supplies;
  credit(player, Math.floor((def.cost * rules.sellRefundPercent) / PERCENT));
  despawnEntity(world, structureId);
  world.events.push({
    type: "structureSold",
    id: structureId,
    w: def.footprint.w,
    h: def.footprint.h,
    refund: player.supplies - before,
    ...site,
  });
  return null;
}
