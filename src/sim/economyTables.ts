import type { DefLookup, DefTables } from "./defs";

const MAX_CARGO = 0x7fffffff;

export interface EconomyTables {
  readonly capacity: Int32Array;
  readonly rate: Int32Array;
  readonly unloadRate: Int32Array;
  readonly creditsPerUnit: Int32Array;
  readonly footprintW: Int32Array;
  readonly footprintH: Int32Array;
}

export interface HarvesterSpec {
  readonly capacity: number;
  readonly rate: number;
}

export interface RefinerySpec {
  readonly unloadRate: number;
  readonly creditsPerUnit: number;
  readonly footprintW: number;
  readonly footprintH: number;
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
  const footprint = (index: number): { w: number; h: number } | undefined =>
    defs.structureAt(index)?.footprint;
  return {
    capacity: column(tables, (i) => Math.min(harvest(i)?.capacity ?? 0, MAX_CARGO)),
    rate: column(tables, (i) => Math.min(harvest(i)?.rate ?? 0, MAX_CARGO)),
    unloadRate: column(tables, (i) => refine(i)?.unloadRate ?? 0),
    creditsPerUnit: column(tables, (i) => refine(i)?.creditsPerUnit ?? 0),
    footprintW: column(tables, (i) => footprint(i)?.w ?? 0),
    footprintH: column(tables, (i) => footprint(i)?.h ?? 0),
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
    footprintW: tables.footprintW[def],
    footprintH: tables.footprintH[def],
  };
}
