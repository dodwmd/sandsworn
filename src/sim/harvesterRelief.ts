import type { ReplacementHarvesterRules } from "../data/rules";
import type { DefLookup } from "./defs";
import { createCourierGuard } from "./courierGuard";
import { advanceCouriers, callInHarvester } from "./reliefCourier";
import { reliefRequests } from "./reliefNeed";
import { reliefPlanOf } from "./reliefPlan";
import type { Sim } from "./tick";

export function installHarvesterRelief(
  sim: Sim,
  defs: DefLookup,
  rules: ReplacementHarvesterRules,
): void {
  const plan = reliefPlanOf(defs, rules);
  sim.setGuard("courier", createCourierGuard(plan));
  sim.systems.push((world) => {
    advanceCouriers(world, plan);
    if (world.tick === 0 || world.tick % plan.intervalTicks !== 0) return;
    for (const request of reliefRequests(world, plan)) callInHarvester(world, plan, request);
  });
}
