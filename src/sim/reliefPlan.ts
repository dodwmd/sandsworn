import type { ReplacementHarvesterRules } from "../data/rules";
import type { DefLookup, UnitEntry } from "./defs";

export interface ReliefPlan {
  readonly defs: DefLookup;
  readonly intervalTicks: number;
  readonly harvester: UnitEntry;
  readonly lifter: UnitEntry;
}

function requireUnit(defs: DefLookup, id: string): UnitEntry {
  const entry = defs.unit(id);
  if (!entry) throw new Error(`replacementHarvester names unknown unit '${id}'`);
  return entry;
}

export function reliefPlanOf(defs: DefLookup, rules: ReplacementHarvesterRules): ReliefPlan {
  return {
    defs,
    intervalTicks: rules.intervalTicks,
    harvester: requireUnit(defs, rules.harvester),
    lifter: requireUnit(defs, rules.lifter),
  };
}
