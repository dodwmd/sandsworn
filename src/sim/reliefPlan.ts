import type { ReplacementHarvesterRules } from "../data/rules";
import type { UnitDef } from "../data/schema";
import type { DefLookup, UnitEntry } from "./defs";
import { isCarriableClass } from "./lift/liftTable";

export interface ReliefPlan {
  readonly defs: DefLookup;
  readonly intervalTicks: number;
  readonly harvester: UnitEntry;
  readonly lifter: UnitEntry;
}

interface Job {
  readonly role: string;
  readonly fits: (unit: UnitDef) => boolean;
}

const HARVESTER_JOB: Job = {
  role: "harvester",
  fits: (unit) => unit.harvest !== undefined && isCarriableClass(unit.class),
};
const LIFTER_JOB: Job = { role: "lifter", fits: (unit) => (unit.lift?.capacity ?? 0) >= 1 };

function requireUnit(defs: DefLookup, id: string, job: Job): UnitEntry {
  const entry = defs.unit(id);
  if (!entry) throw new Error(`replacementHarvester names unknown unit '${id}'`);
  if (!job.fits(entry.def))
    throw new Error(`replacementHarvester ${job.role} '${id}' cannot do that job`);
  return entry;
}

export function reliefPlanOf(defs: DefLookup, rules: ReplacementHarvesterRules): ReliefPlan {
  return {
    defs,
    intervalTicks: rules.intervalTicks,
    harvester: requireUnit(defs, rules.harvester, HARVESTER_JOB),
    lifter: requireUnit(defs, rules.lifter, LIFTER_JOB),
  };
}
