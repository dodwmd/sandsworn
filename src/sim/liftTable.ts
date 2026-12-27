import { defsInIndexOrder, type OrderedDef } from "./defs";

const CARRIABLE_CLASSES: ReadonlySet<string> = new Set(["vehicle", "harvester"]);

export interface LiftEntry {
  readonly capacity: number;
  readonly carriable: boolean;
  readonly flier: boolean;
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
  if (entry.kind !== "unit") return { capacity: 0, carriable: false, flier: false };
  return {
    capacity: entry.def.lift?.capacity ?? 0,
    carriable: CARRIABLE_CLASSES.has(entry.def.class),
    flier: entry.def.class === "air",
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

export function fliersOf(table: LiftTable): readonly boolean[] {
  return table.map((entry) => entry.flier);
}
