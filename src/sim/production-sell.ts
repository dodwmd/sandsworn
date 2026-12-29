import type { RejectReason } from "./commands";
import { EntityKind } from "./defs";
import type { ProductionContext } from "./production-context";
import { credit } from "./production-math";
import { despawnEntity } from "./world";
import type { Player, World } from "./world";

const PERCENT = 100;

function structuresOwnedBy(world: World, player: number): number {
  const { store } = world;
  let count = 0;
  for (const id of store.alive()) {
    if (store.owner[id] === player && store.kind[id] === EntityKind.structure) count++;
  }
  return count;
}

export function sellStructure(
  ctx: ProductionContext,
  player: Player,
  structureId: number,
): RejectReason | null {
  const { world, defs, rules } = ctx;
  const { store } = world;
  const def = defs.structureAt(store.def[structureId]);
  if (!def) return "invalidTarget";
  if (structuresOwnedBy(world, player.id) <= 1) return "lastStructure";
  credit(player, Math.floor((def.cost * rules.sellRefundPercent) / PERCENT));
  despawnEntity(world, structureId);
  return null;
}
