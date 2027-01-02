import type { RejectReason } from "./commands";
import { canBuildSlab } from "./placement";
import type { ProductionContext } from "./production-context";
import { committedSupplies } from "./production-queue";
import type { Player } from "./world";

const SLAB_REFUSALS = {
  outOfBounds: "invalidTile",
  notRock: "notRock",
  alreadySlab: "alreadySlab",
  notAdjacent: "notAdjacent",
  notSeen: "notSeen",
} as const satisfies Record<string, RejectReason>;

export function placeSlab(
  ctx: ProductionContext,
  player: Player,
  tile: { x: number; y: number },
): RejectReason | null {
  const { world, rules } = ctx;
  const verdict = canBuildSlab(world.grid, tile.x, tile.y, (x, y) => ctx.sees(player.id, x, y));
  if (!verdict.ok) return SLAB_REFUSALS[verdict.reason];
  if (player.supplies - committedSupplies(world, player.id) < rules.slabCost) {
    return "notEnoughSupplies";
  }
  player.supplies -= rules.slabCost;
  world.grid.setSlab(tile.x, tile.y, true);
  world.events.push({ type: "slabPlaced", player: player.id, x: tile.x, y: tile.y });
  return null;
}
