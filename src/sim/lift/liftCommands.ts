import type { Command, RejectReason } from "../commands";
import { bindTarget } from "../entityRef";
import { cargoOf, NOT_CARRIED } from "./liftCargo";
import { liftEntryOf, type LiftTable } from "./liftTable";
import { Order } from "../orderState";
import { resetOrder } from "../orders";
import type { CommandHandler } from "../tick";
import type { World } from "../world";

type Pickup = Extract<Command, { type: "liftPickup" }>;
type Drop = Extract<Command, { type: "liftDrop" }>;

function capacityOf(world: World, table: LiftTable, lifter: number): number {
  return liftEntryOf(table, world.store.def[lifter]).capacity;
}

function isCarriable(world: World, table: LiftTable, target: number): boolean {
  const { store } = world;
  return store.carriedBy[target] === NOT_CARRIED && liftEntryOf(table, store.def[target]).carriable;
}

function pickUp(world: World, table: LiftTable, command: Pickup): RejectReason | null {
  const capacity = capacityOf(world, table, command.lifterId);
  if (capacity === 0) return "notAllowed";
  if (!isCarriable(world, table, command.targetId)) return "invalidTarget";
  if (cargoOf(world, command.lifterId).length >= capacity) return "overCapacity";
  resetOrder(world, command.lifterId, Order.Pickup);
  bindTarget(world.store, command.lifterId, command.targetId);
  return null;
}

function dropOff(world: World, table: LiftTable, command: Drop): RejectReason | null {
  if (capacityOf(world, table, command.lifterId) === 0) return "notAllowed";
  if (cargoOf(world, command.lifterId).length === 0) return "notCarrying";
  resetOrder(world, command.lifterId, Order.Drop);
  world.store.destX[command.lifterId] = command.x;
  world.store.destY[command.lifterId] = command.y;
  return null;
}

export function createLiftHandler(table: LiftTable): CommandHandler {
  return (world, _player, command) => {
    if (command.type === "liftPickup") return pickUp(world, table, command);
    if (command.type === "liftDrop") return dropOff(world, table, command);
    return null;
  };
}
