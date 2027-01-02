import type { DefLookup, DefTables } from "./defs";
import { defSpeedTable } from "./unitSpeeds";

export interface EconomyTables {
  readonly capacity: Int32Array;
  readonly rate: Int32Array;
  readonly unloadRate: Int32Array;
  readonly creditsPerUnit: Int32Array;
  readonly speed: Int32Array;
}

export interface HarvesterSpec {
  readonly capacity: number;
  readonly rate: number;
}

export interface RefinerySpec {
  readonly unloadRate: number;
  readonly creditsPerUnit: number;
}

type Tables = Pick<DefTables, "structures" | "units">;

function column(tables: Tables, pick: (index: number) => number): Int32Array {
  const count = tables.structures.size + tables.units.size;
  return Int32Array.from({ length: count }, (_, index) => pick(index));
}

export function economyTables(tables: Tables, defs: DefLookup): EconomyTables {
  const harvest = (index: number): { capacity: number; rate: number } | undefined =>
    defs.unitAt(index)?.harvest;
  const refine = (index: number): { unloadRate: number; creditsPerUnit: number } | undefined =>
    defs.structureAt(index)?.refine;
  return {
    capacity: column(tables, (i) => harvest(i)?.capacity ?? 0),
    rate: column(tables, (i) => harvest(i)?.rate ?? 0),
    unloadRate: column(tables, (i) => refine(i)?.unloadRate ?? 0),
    creditsPerUnit: column(tables, (i) => refine(i)?.creditsPerUnit ?? 0),
    speed: defSpeedTable(tables, defs),
  };
}

function inRange(tables: EconomyTables, def: number): boolean {
  return def >= 0 && def < tables.capacity.length;
}

export function harvesterSpecAt(tables: EconomyTables, def: number): HarvesterSpec | null {
  if (!inRange(tables, def) || tables.capacity[def] === 0) return null;
  return { capacity: tables.capacity[def], rate: tables.rate[def] };
}

export function refinerySpecAt(tables: EconomyTables, def: number): RefinerySpec | null {
  if (!inRange(tables, def) || tables.unloadRate[def] === 0) return null;
  return {
    unloadRate: tables.unloadRate[def],
    creditsPerUnit: tables.creditsPerUnit[def],
  };
}
