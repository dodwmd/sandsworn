import type { ProductionRules } from "../data/rules";
import type { Command, RejectReason } from "./commands";
import type { DefLookup } from "./defs";
import { hasLowPower, updatePower } from "./power";
import { playerOf, type ProductionContext } from "./production-context";
import { owedAt, scaled } from "./production-math";
import { placeStructure } from "./production-place";
import { placeSlab } from "./production-slab";
import { runRepairs, toggleRepair } from "./production-repair";
import { sellStructure } from "./production-sell";
import { cancelQueue, queueStructure, queueUnit } from "./production-queue";
import { clearRally, setRally } from "./production-rally";
import { spawnUnit } from "./production-spawn";
import { sweepOrphans } from "./production-sweep";
import { occupiedTiles } from "./occupancy";
import { STRUCTURE_QUEUE, type QueueItem } from "./production-state";
import type { CommandHandler, Sim, System } from "./tick";
import type { Player, World } from "./world";

function queueKey(item: QueueItem): number {
  return item.producerId === STRUCTURE_QUEUE ? -1 - item.player : item.producerId;
}

function advance(rules: ProductionRules, item: QueueItem, player: Player): boolean {
  const rate = hasLowPower(player)
    ? Math.max(1, scaled(item.buildSpeed, rules.lowPowerBuildSpeed))
    : item.buildSpeed;
  const progress = Math.min(item.progress + rate, item.total);
  const charge = owedAt(item, progress) - item.spent;
  if (charge > player.supplies) return false;
  player.supplies -= charge;
  item.spent += charge;
  item.progress = progress;
  return progress >= item.total;
}

interface QueueRun {
  readonly ctx: ProductionContext;
  readonly active: Set<number>;
  readonly occupied: () => Set<number>;
}

function lazily<T>(make: () => T): () => T {
  let value: T | undefined;
  return () => (value ??= make());
}

function trySpawn({ ctx, occupied }: QueueRun, item: QueueItem): boolean {
  const event = spawnUnit(ctx, item, occupied());
  if (event) ctx.world.events.push(event);
  return event !== null;
}

function isConsumed(run: QueueRun, item: QueueItem, player: Player): boolean {
  if (!item.ready) {
    if (run.active.has(queueKey(item))) return false;
    run.active.add(queueKey(item));
    if (!advance(run.ctx.rules, item, player)) return false;
    item.ready = true;
    if (item.producerId === STRUCTURE_QUEUE)
      run.ctx.world.events.push({
        type: "structureReady",
        itemId: item.id,
        player: item.player,
      });
  }
  return item.producerId !== STRUCTURE_QUEUE && trySpawn(run, item);
}

function runQueues(ctx: ProductionContext): void {
  const run: QueueRun = {
    ctx,
    active: new Set<number>(),
    occupied: lazily(() => occupiedTiles(ctx.world, ctx.defs)),
  };
  const consumed = new Set<number>();
  for (const item of ctx.world.production.items) {
    const player = playerOf(ctx.world, item.player);
    if (player && isConsumed(run, item, player)) consumed.add(item.id);
  }
  ctx.world.production.items = ctx.world.production.items.filter((item) => !consumed.has(item.id));
}

function forPlayer(
  ctx: ProductionContext,
  playerId: number,
  run: (player: Player) => RejectReason | null,
): RejectReason | null {
  const player = playerOf(ctx.world, playerId);
  return player ? run(player) : "wrongOwner";
}

function dispatch(ctx: ProductionContext, playerId: number, command: Command): RejectReason | null {
  switch (command.type) {
    case "queueStructure":
      return forPlayer(ctx, playerId, (p) => queueStructure(ctx, p, command.structureId));
    case "queueUnit":
      return forPlayer(ctx, playerId, (p) => queueUnit(ctx, p, command.producerId, command.unitId));
    case "cancelQueue":
      return forPlayer(ctx, playerId, (p) => cancelQueue(ctx, p, command.itemId));
    case "placeStructure":
      return forPlayer(ctx, playerId, (p) => placeStructure(ctx, p, command.structureId, command));
    case "placeSlab":
      return forPlayer(ctx, playerId, (p) => placeSlab(ctx, p, command));
    case "sell":
      return forPlayer(ctx, playerId, (p) => sellStructure(ctx, p, command.structureId));
    case "repair":
      return toggleRepair(ctx, command.structureId);
    case "setRally":
      return setRally(ctx, command.producerId, command.x, command.y);
    case "clearRally":
      return clearRally(ctx, command.producerId);
    default:
      return null;
  }
}

export function installProduction(sim: Sim, defs: DefLookup, rules: ProductionRules): void {
  const contextOf = (world: World): ProductionContext => ({
    world,
    defs,
    rules,
    sees: (player, x, y) => sim.fog?.isVisible(player, x, y) ?? true,
  });
  const system: System = (world) => {
    updatePower(world, defs);
    sweepOrphans(world);
    runQueues(contextOf(world));
    runRepairs(contextOf(world));
  };
  const handler: CommandHandler = (world, playerId, command) =>
    dispatch(contextOf(world), playerId, command);
  sim.systems.push(system);
  sim.handlers.push(handler);
}
