import type { StructureDef, UnitDef } from "../data/schema";

export const MAX_SUPPLIES = 0x7fffffff;
export const MAX_CARGO = 0x7fffffff;

export interface HarvesterSpec {
  capacity: number;
  rate: number;
}

interface RefinerySpec {
  unloadRate: number;
  creditsPerUnit: number;
  footprint: { w: number; h: number };
}

export interface EconomyDefs {
  harvesters: ReadonlyMap<number, HarvesterSpec>;
  refineries: ReadonlyMap<number, RefinerySpec>;
}

type UnitInput = Pick<UnitDef, "harvest">;
type StructureInput = Pick<StructureDef, "refine" | "footprint">;

function clampCargo(value: number): number {
  return Math.min(value, MAX_CARGO);
}

export function buildEconomyDefs(
  units: ReadonlyMap<string, UnitInput>,
  structures: ReadonlyMap<string, StructureInput>,
): EconomyDefs {
  const harvesters = new Map<number, HarvesterSpec>();
  const refineries = new Map<number, RefinerySpec>();
  let index = 0;
  for (const { harvest } of units.values()) {
    if (harvest) {
      harvesters.set(index, {
        capacity: clampCargo(harvest.capacity),
        rate: clampCargo(harvest.rate),
      });
    }
    index++;
  }
  for (const { refine, footprint } of structures.values()) {
    if (refine) refineries.set(index, { ...refine, footprint });
    index++;
  }
  return { harvesters, refineries };
}
