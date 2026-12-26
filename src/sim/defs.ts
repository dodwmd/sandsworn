import type { FactionDef, StructureDef, UnitDef } from "../data/schema";

export const EntityKind = { unit: 1, structure: 2 } as const;

export interface DefTables {
  readonly factions: ReadonlyMap<string, FactionDef>;
  readonly structures: ReadonlyMap<string, StructureDef>;
  readonly units: ReadonlyMap<string, UnitDef>;
}

interface Indexed<T> {
  readonly index: number;
  readonly def: T;
}

export interface DefLookup {
  faction(id: string): FactionDef | undefined;
  structure(id: string): Indexed<StructureDef> | undefined;
  unit(id: string): Indexed<UnitDef> | undefined;
  structureAt(index: number): StructureDef | undefined;
  unitAt(index: number): UnitDef | undefined;
}

function indexAll<T extends { id: string }>(
  defs: ReadonlyMap<string, T>,
  offset: number,
): Map<string, Indexed<T>> {
  const indexed = new Map<string, Indexed<T>>();
  let index = offset;
  for (const def of defs.values()) indexed.set(def.id, { index: index++, def });
  return indexed;
}

export function createDefLookup(tables: DefTables): DefLookup {
  const structures = indexAll(tables.structures, 0);
  const units = indexAll(tables.units, tables.structures.size);
  const structureList = [...tables.structures.values()];
  const unitList = [...tables.units.values()];
  return {
    faction: (id) => tables.factions.get(id),
    structure: (id) => structures.get(id),
    unit: (id) => units.get(id),
    structureAt: (index) => (index < 0 ? undefined : structureList.at(index)),
    unitAt: (index) =>
      index < structureList.length ? undefined : unitList.at(index - structureList.length),
  };
}
