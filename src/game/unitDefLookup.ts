import type { StructureDef, UnitDef } from "../data/schema";
import { defsInIndexOrder, EntityKind } from "../sim/defs";

export type UnitDefLookup = (def: number, kind: number) => UnitDef | undefined;

interface DefSource {
  readonly structures: ReadonlyMap<string, StructureDef>;
  readonly units: ReadonlyMap<string, UnitDef>;
}

export function createUnitDefLookup(source: DefSource): UnitDefLookup {
  const ordered = defsInIndexOrder(source.structures, source.units);
  return (def, kind) => {
    const entry = def < 0 ? undefined : ordered.at(def);
    return kind === EntityKind.unit && entry?.kind === "unit" ? entry.def : undefined;
  };
}
