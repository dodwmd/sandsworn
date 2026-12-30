import type { StructureDef, UnitDef } from "../data/schema";
import { defsInIndexOrder } from "../sim/defs";

interface DefSource {
  readonly structures: ReadonlyMap<string, StructureDef>;
  readonly units: ReadonlyMap<string, UnitDef>;
}

export type ProducerLookup = (def: number) => boolean;

export function createProducerLookup(source: DefSource): ProducerLookup {
  const ordered = defsInIndexOrder(source.structures, source.units);
  return (def) => {
    const entry = ordered.at(def);
    return entry?.kind === "structure" && entry.def.produces.length > 0;
  };
}
