import type { StructureDef, UnitDef } from "../data/schema";
import { defsInIndexOrder } from "../sim/defs";

interface DefSource {
  readonly structures: ReadonlyMap<string, StructureDef>;
  readonly units: ReadonlyMap<string, UnitDef>;
}

export type RefineryLookup = (def: number) => boolean;

export function createRefineryLookup(source: DefSource): RefineryLookup {
  const ordered = defsInIndexOrder(source.structures, source.units);
  return (def) => {
    const entry = def < 0 ? undefined : ordered.at(def);
    return entry?.kind === "structure" && entry.def.function === "refinery";
  };
}
