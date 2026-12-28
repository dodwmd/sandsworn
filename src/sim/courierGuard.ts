import { fieldsOf, isKnownType } from "./command-schema";
import { CourierLeg } from "./courierDuty";
import type { ReliefPlan } from "./reliefPlan";
import type { CommandHandler } from "./tick";
import type { World } from "./world";

const UNIT_FIELDS: ReadonlySet<string> = new Set(["units", "own"]);

function namedIds(command: object): number[] {
  const record = command as Record<string, unknown>;
  if (!isKnownType(record.type)) return [];
  return fieldsOf(record.type)
    .filter(([, kind]) => UNIT_FIELDS.has(kind))
    .flatMap(([field]) => [record[field]].flat() as number[]);
}

function isCourier(world: World, plan: ReliefPlan, id: number): boolean {
  const { store } = world;
  return store.def[id] === plan.lifter.index && store.timer[id] !== CourierLeg.None;
}

export function createCourierGuard(plan: ReliefPlan): CommandHandler {
  return (world, _player, command) =>
    namedIds(command).some((id) => isCourier(world, plan, id)) ? "courierDuty" : null;
}
