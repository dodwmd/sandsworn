import type { ProductionRules } from "../data/rules";
import type { Command, RejectReason } from "./commands";
import type { DefLookup } from "./defs";
import { hasLowPower, updatePower } from "./power";
import { playerOf, type ProductionContext } from "./production-context";
import { owedAt, scaled } from "./production-math";
import { placeStructure } from "./production-place";
import {
  cancelQueue,
  queueStructure,
  queueUnit,
  refundOrphans,
  setRally,
} from "./production-queue";
import { spawnUnit } from "./production-spawn";
import { STRUCTURE_QUEUE, type QueueItem } from "./production-state";
import type { CommandHandler, Sim, System } from "./tick";
import type { Player, World } from "./world";

function queueKey(item: QueueItem): number {
  return item.producerId === STRUCTURE_QUEUE ? -1 - item.player : item.producerId;
}

function advance(rules: ProductionRules, item: QueueItem, player: Player): boolean {
  const rate = hasLowPower(player)
    ? scaled(item.buildSpeed, rules.lowPowerBuildSpeed)
    : item.buildSpeed;
  const progress = Math.min(item.progress + rate, item.total);
  const charge = owedAt(item, progress) - item.spent;
  if (charge > player.supplies) return false;
  player.supplies -= charge;
  item.spent += charge;
  item.progress = progress;
  return progress >= item.total;
}

function trySpawn(ctx: ProductionContext, item: QueueItem): boolean {
  const event = spawnUnit(ctx, item);
  if (event) ctx.world.events.push(event);
  return event !== null;
}

function isConsumed(
  ctx: ProductionContext,
  item: QueueItem,
  player: Player,
  active: Set<number>,
): boolean {
  if (!item.ready) {
    if (active.has(queueKey(item))) return false;
    active.add(queueKey(item));
    if (!advance(ctx.rules, item, player)) return false;
    item.ready = true;
    if (item.producerId === STRUCTURE_QUEUE)
      ctx.world.events.push({ type: "buildComplete", id: item.id });
  }
  return item.producerId !== STRUCTURE_QUEUE && trySpawn(ctx, item);
}

function runQueues(ctx: ProductionContext): void {
  const active = new Set<number>();
  const consumed = new Set<number>();
  for (const item of ctx.world.production.items) {
    const player = playerOf(ctx.world, item.player);
    if (player && isConsumed(ctx, item, player, active)) consumed.add(item.id);
  }
  ctx.world.production.items = ctx.world.production.items.filter((item) => !consumed.has(item.id));
}

function dispatch(ctx: ProductionContext, player: Player, command: Command): RejectReason | null {
  switch (command.type) {
    case "queueStructure":
      return queueStructure(ctx, player, command.structureId);
    case "queueUnit":
      return queueUnit(ctx, player, command.producerId, command.unitId);
    case "cancelQueue":
      return cancelQueue(ctx, player, command.itemId);
    case "placeStructure":
      return placeStructure(ctx, player, command.structureId, command);
    case "setRally":
      return setRally(ctx, command.producerId, command.x, command.y);
    default:
      return null;
  }
}

export function installProduction(sim: Sim, defs: DefLookup, rules: ProductionRules): void {
  const contextOf = (world: World): ProductionContext => ({ world, defs, rules });
  const system: System = (world) => {
    updatePower(world, defs);
    refundOrphans(contextOf(world));
    runQueues(contextOf(world));
  };
  const handler: CommandHandler = (world, playerId, command) => {
    const player = playerOf(world, playerId);
    return player ? dispatch(contextOf(world), player, command) : "wrongOwner";
  };
  sim.systems.push(system);
  sim.handlers.push(handler);
}
