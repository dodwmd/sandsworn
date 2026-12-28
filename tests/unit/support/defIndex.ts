import { createDefLookup, type DefTables } from "../../../src/sim/defs";

type IndexedTables = Pick<DefTables, "structures" | "units">;

export function defIndexOf(tables: IndexedTables, id: string): number {
  const lookup = createDefLookup({ factions: new Map(), ...tables });
  const entry = lookup.structure(id) ?? lookup.unit(id);
  if (!entry) throw new RangeError(`no def '${id}' in the table`);
  return entry.index;
}
