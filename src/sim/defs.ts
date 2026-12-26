import { MAX_PRODUCTION_MODIFIER } from "../data/limits";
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

interface ModifierRange {
  readonly key: string;
  readonly min: number;
}

const MODIFIER_RANGES: readonly ModifierRange[] = [
  { key: "buildSpeed", min: 1 },
  { key: "unitHealth", min: 1 },
  { key: "unitCost", min: 0 },
];

function checkFactionModifiers(faction: FactionDef): void {
  for (const { key, min } of MODIFIER_RANGES) {
    if (!Object.hasOwn(faction.modifiers, key)) continue;
    const value = faction.modifiers[key];
    if (value >= min && value <= MAX_PRODUCTION_MODIFIER) continue;
    throw new Error(
      `faction ${faction.id}: modifier ${key} must be ${String(min)} to ${String(MAX_PRODUCTION_MODIFIER)}, got ${String(value)}`,
    );
  }
}

export function defsInIndexOrder<S, U>(
  structures: ReadonlyMap<string, S>,
  units: ReadonlyMap<string, U>,
): (S | U)[] {
  return [...structures.values(), ...units.values()];
}

/** The one registry of entity `def` indexes: structures in data order first, then units in data order. */
export function createDefLookup(tables: DefTables): DefLookup {
  for (const faction of tables.factions.values()) checkFactionModifiers(faction);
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
