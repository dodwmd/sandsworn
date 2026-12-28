import { fieldsOf } from "./command-schema";
import { isCourier } from "./courierDuty";
import type { ReliefPlan } from "./reliefPlan";
import type { CommandHandler } from "./tick";

export function createCourierGuard(plan: ReliefPlan): CommandHandler {
  return (world, _player, command) => {
    const named = command as unknown as Record<string, number | number[]>;
    const courier = (id: number): boolean => isCourier(world.store, plan.lifter.index, id);
    for (const [field, kind] of fieldsOf(command.type)) {
      const value = named[field];
      if (kind === "own" && courier(value as number)) return "courierDuty";
      if (kind !== "units") continue;
      const kept = (value as number[]).filter((id) => !courier(id));
      if (kept.length === 0) return "courierDuty";
      named[field] = kept;
    }
    return null;
  };
}
