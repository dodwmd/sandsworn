import type { Command } from "./commands";
import { harvesterSpecAt, type EconomyTables } from "./economyTables";
import { HarvestState } from "./harvestState";
import { Order } from "./orderState";
import { resetOrder } from "./orders";
import type { World } from "./world";

type UnitCommand = Extract<Command, { unitIds: readonly number[] }>;

function holdHarvesters(world: World, tables: EconomyTables, unitIds: readonly number[]): void {
  for (const id of unitIds) {
    if (harvesterSpecAt(tables, world.store.def[id])) resetOrder(world, id, Order.Hold);
  }
}

export function endHarvestLoops(world: World, tables: EconomyTables, command: UnitCommand): void {
  for (const id of command.unitIds) {
    world.store.state[id] = HarvestState.Idle;
    world.store.loops[id] = 0;
  }
  if (command.type === "stop") holdHarvesters(world, tables, command.unitIds);
}
