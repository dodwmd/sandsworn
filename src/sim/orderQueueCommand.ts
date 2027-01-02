import type { Command, RejectReason } from "./commands";
import type { DefLookup } from "./defs";
import type { GroundView } from "./fliers";
import { cargoOf } from "./lift/liftCargo";
import type { OrderLeg } from "./orderQueue";
import { Order } from "./orderState";
import { applyOrder } from "./orders";
import type { CommandHandler } from "./tick";
import type { World } from "./world";

export interface OrderQueueOptions {
  readonly defs: DefLookup;
  readonly limit: number;
  readonly ground: GroundView;
}

type Queueable = Extract<Command, { type: "move" | "attackMove" | "attack" }>;

export function isQueuedOrder(command: Command): command is Queueable {
  const queueable = ["move", "attackMove", "attack"].includes(command.type);
  return queueable && (command as Queueable).queued === true;
}

function isBusy(world: World, id: number): boolean {
  const { store, orderQueue } = world;
  const idle = store.order[id] === Order.Idle || store.order[id] === Order.Hold;
  return !idle || orderQueue.lengthOf(id) > 0;
}

function cannotQueue(world: World, options: OrderQueueOptions, id: number): boolean {
  const unit = options.defs.unitAt(world.store.def[id]);
  if (unit?.harvest !== undefined) return true;
  if (unit?.lift === undefined) return false;
  const { order } = world.store;
  return order[id] === Order.Pickup || order[id] === Order.Drop || cargoOf(world, id).length > 0;
}

function refusalFor(world: World, options: OrderQueueOptions, ids: number[]): RejectReason | null {
  if (ids.length === 0) return "cannotQueue";
  const full = ids.some(
    (id) => isBusy(world, id) && world.orderQueue.lengthOf(id) >= options.limit,
  );
  return full ? "orderQueueFull" : null;
}

function legOf(world: World, command: Queueable): OrderLeg {
  if (command.type === "attack") {
    const { targetId } = command;
    return { order: Order.Attack, x: 0, y: 0, targetId, targetGen: world.store.gen[targetId] };
  }
  const order = command.type === "move" ? Order.Move : Order.AttackMove;
  return { order, x: command.x, y: command.y, targetId: -1, targetGen: 0 };
}

function startIdle(
  world: World,
  options: OrderQueueOptions,
  command: Queueable,
  ids: number[],
): void {
  if (ids.length > 0) applyOrder(world, { ...command, unitIds: ids }, options.ground);
}

function namedUnits(command: Queueable): number[] {
  return [...new Set(command.unitIds)].sort((a, b) => a - b);
}

export function createQueueGuard(options: OrderQueueOptions): CommandHandler {
  return (world, player, command) => {
    if (!isQueuedOrder(command)) return null;
    const named = namedUnits(command);
    const queueable = named.filter((id) => !cannotQueue(world, options, id));
    const refusal = refusalFor(world, options, queueable);
    if (refusal !== null || queueable.length === named.length) return refusal;
    command.unitIds = queueable;
    world.events.push({ type: "queueSkipped", player });
    return null;
  };
}

function startOrAppend(world: World, options: OrderQueueOptions, command: Queueable): void {
  const ids = namedUnits(command);
  const busy = ids.filter((id) => isBusy(world, id));
  for (const id of busy) world.orderQueue.append(id, legOf(world, command));
  const idle = ids.filter((id) => !busy.includes(id));
  startIdle(world, options, command, idle);
}

export function createQueueHandler(options: OrderQueueOptions): CommandHandler {
  return (world, _player, command) => {
    if (isQueuedOrder(command)) startOrAppend(world, options, command);
    return null;
  };
}
