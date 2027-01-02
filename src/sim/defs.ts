import { MAX_PRODUCTION_MODIFIER } from "../data/limits";
import type { GameData } from "../data/loader";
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

export type UnitEntry = Indexed<UnitDef>;

export interface DefLookup {
  faction(id: string): FactionDef | undefined;
  structure(id: string): Indexed<StructureDef> | undefined;
  unit(id: string): Indexed<UnitDef> | undefined;
  structureAt(index: number): StructureDef | undefined;
  unitAt(index: number): UnitDef | undefined;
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

export interface DefSource {
  readonly data: GameData;
  readonly defs: DefLookup;
}

export type OrderedDef<S, U> =
  { readonly kind: "structure"; readonly def: S } | { readonly kind: "unit"; readonly def: U };

/**
 * The single definition of the entity `def` index: a def's index is its position in this list
 * (structures in data order, then units in data order). Anything that needs a table or lookup
 * keyed by `def` must derive its order from here.
 */
export function defsInIndexOrder<S, U>(
  structures: ReadonlyMap<string, S>,
  units: ReadonlyMap<string, U>,
): OrderedDef<S, U>[] {
  return [
    ...[...structures.values()].map((def): OrderedDef<S, U> => ({ kind: "structure", def })),
    ...[...units.values()].map((def): OrderedDef<S, U> => ({ kind: "unit", def })),
  ];
}

type OrderedEntry = OrderedDef<StructureDef, UnitDef> | undefined;

function indexById<T extends { id: string }>(
  ordered: readonly OrderedEntry[],
  pick: (entry: OrderedEntry) => T | undefined,
): Map<string, Indexed<T>> {
  const indexed = new Map<string, Indexed<T>>();
  ordered.forEach((entry, index) => {
    const def = pick(entry);
    if (def) indexed.set(def.id, { index, def });
  });
  return indexed;
}

const pickStructure = (entry: OrderedEntry): StructureDef | undefined =>
  entry?.kind === "structure" ? entry.def : undefined;
const pickUnit = (entry: OrderedEntry): UnitDef | undefined =>
  entry?.kind === "unit" ? entry.def : undefined;

export function createDefLookup(tables: DefTables): DefLookup {
  for (const faction of tables.factions.values()) checkFactionModifiers(faction);
  const ordered: readonly OrderedEntry[] = defsInIndexOrder(tables.structures, tables.units);
  const structures = indexById(ordered, pickStructure);
  const units = indexById(ordered, pickUnit);
  return {
    faction: (id) => tables.factions.get(id),
    structure: (id) => structures.get(id),
    unit: (id) => units.get(id),
    structureAt: (index) => pickStructure(ordered[index]),
    unitAt: (index) => pickUnit(ordered[index]),
  };
}

export function trainsUnits(def: StructureDef): boolean {
  return def.produces.length > 0;
}
