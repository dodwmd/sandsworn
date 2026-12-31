import type { StructureDef, UnitDef } from "../data/schema";
import { defsInIndexOrder } from "../sim/defs";

export interface DefSource {
  readonly structures: ReadonlyMap<string, StructureDef>;
  readonly units: ReadonlyMap<string, UnitDef>;
}

export type StructureLookup = (def: number) => boolean;

export function createStructureLookup(
  source: DefSource,
  matches: (def: StructureDef) => boolean,
): StructureLookup {
  const ordered = defsInIndexOrder(source.structures, source.units);
  return (def) => {
    const entry = ordered.at(def);
    return entry?.kind === "structure" && matches(entry.def);
  };
}
