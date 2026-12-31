import type { StructureDef, UnitDef } from "../data/schema";
import { defsInIndexOrder, EntityKind } from "../sim/defs";

export type StructureDefLookup = (def: number, kind: number) => StructureDef | undefined;

interface DefSource {
  readonly structures: ReadonlyMap<string, StructureDef>;
  readonly units: ReadonlyMap<string, UnitDef>;
}

export function createStructureDefLookup(source: DefSource): StructureDefLookup {
  const ordered = defsInIndexOrder(source.structures, source.units);
  return (def, kind) => {
    const entry = def < 0 ? undefined : ordered.at(def);
    return kind === EntityKind.structure && entry?.kind === "structure" ? entry.def : undefined;
  };
}
