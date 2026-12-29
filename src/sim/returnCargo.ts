import type { Command, RejectReason } from "./commands";
import { nearestRefinery } from "./economySearch";
import { harvesterSpecAt, type EconomyTables } from "./economyTables";
import type { World } from "./world";

export interface CargoReturner {
  returnNow(id: number): void;
}

function rejectionFor(
  world: World,
  tables: EconomyTables,
  ids: readonly number[],
): RejectReason | null {
  if (ids.some((id) => !harvesterSpecAt(tables, world.store.def[id]))) return "notHarvester";
  if (ids.some((id) => !nearestRefinery(world, tables, id))) return "noRefinery";
  return null;
}

export function returnCargo(
  world: World,
  tables: EconomyTables,
  command: Extract<Command, { type: "returnCargo" }>,
  returner: CargoReturner,
): RejectReason | null {
  const rejection = rejectionFor(world, tables, command.unitIds);
  if (rejection) return rejection;
  for (const id of command.unitIds) returner.returnNow(id);
  return null;
}
