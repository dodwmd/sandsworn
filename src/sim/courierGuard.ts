import { fieldsOf } from "./command-schema";
import { isCourier } from "./courierDuty";
import type { ReliefPlan } from "./reliefPlan";
import type { CommandHandler } from "./tick";

export function createCourierGuard(plan: ReliefPlan): CommandHandler {
  return (world, _player, command) => {
    const kinds = new Map(fieldsOf(command.type));
    const courier = (id: unknown): boolean =>
      typeof id === "number" && isCourier(world.store, plan.lifter.index, id);
    for (const [field, value] of Object.entries<unknown>(command)) {
      const kind = kinds.get(field);
      if (kind === "own" && courier(value)) return "courierDuty";
      if (kind !== "units" || !Array.isArray(value)) continue;
      const kept: unknown[] = value.filter((id) => !courier(id));
      if (kept.length === 0) return "courierDuty";
      Reflect.set(command, field, kept);
    }
    return null;
  };
}
