import { defsInIndexOrder, type OrderedDef } from "../defs";

const CARRIABLE_CLASSES: ReadonlySet<string> = new Set(["vehicle", "harvester"]);

export function isCarriableClass(unitClass: string): boolean {
  return CARRIABLE_CLASSES.has(unitClass);
}

export interface LiftEntry {
  readonly capacity: number;
  readonly carriable: boolean;
}

export type LiftTable = readonly LiftEntry[];

interface LiftDefSource {
  readonly class: string;
  readonly lift?: { readonly capacity: number };
}

export interface LiftSource {
  readonly structures: ReadonlyMap<string, unknown>;
  readonly units: ReadonlyMap<string, LiftDefSource>;
}

function entryOf(entry: OrderedDef<unknown, LiftDefSource>): LiftEntry {
  if (entry.kind !== "unit") return { capacity: 0, carriable: false };
  return {
    capacity: entry.def.lift?.capacity ?? 0,
    carriable: isCarriableClass(entry.def.class),
  };
}

export function liftTable({ structures, units }: LiftSource): LiftTable {
  return defsInIndexOrder(structures, units).map(entryOf);
}

export function liftEntryOf(table: LiftTable, def: number): LiftEntry {
  if (def < 0 || def >= table.length) {
    throw new RangeError(`no lift table entry for def ${String(def)}`);
  }
  return table[def];
}
