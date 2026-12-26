import type { FactionDef, StructureDef, UnitDef } from "../data/schema";
import type { SidebarItem } from "./sidebar";

export interface BuildMenuInput {
  faction: FactionDef;
  structures: readonly StructureDef[];
  units: readonly UnitDef[];
  ownedStructureIds: readonly string[];
  supplies: number;
  progress?: ReadonlyMap<string, number>;
}

interface Listing {
  id: string;
  name: string;
  cost: number;
}

function indexById<T extends Listing>(defs: readonly T[]): Map<string, T> {
  return new Map(defs.map((def) => [def.id, def]));
}

function rosterDefs<T extends Listing>(ids: readonly string[], defs: ReadonlyMap<string, T>): T[] {
  return [...new Set(ids)].flatMap((id) => defs.get(id) ?? []);
}

function progressOf(
  id: string,
  progress: ReadonlyMap<string, number> | undefined,
): number | undefined {
  const value = progress?.get(id);
  if (value === undefined || Number.isNaN(value)) return undefined;
  return Math.min(Math.max(value, 0), 1);
}

function toItem(def: Listing, prerequisitesMet: boolean, input: BuildMenuInput): SidebarItem {
  const item: SidebarItem = {
    id: def.id,
    name: def.name,
    cost: def.cost,
    enabled: prerequisitesMet && input.supplies >= def.cost,
  };
  const progress = progressOf(def.id, input.progress);
  if (progress !== undefined) item.progress = progress;
  return item;
}

function structureItem(
  def: StructureDef,
  input: BuildMenuInput,
  owned: ReadonlySet<string>,
): SidebarItem[] {
  if (def.factionOnly !== undefined && def.factionOnly !== input.faction.id) return [];
  return [
    toItem(
      def,
      def.requires.every((id) => owned.has(id)),
      input,
    ),
  ];
}

function unitItem(def: UnitDef, input: BuildMenuInput, owned: ReadonlySet<string>): SidebarItem {
  return toItem(
    def,
    def.producedBy.some((id) => owned.has(id)),
    input,
  );
}

export function buildMenuItems(input: BuildMenuInput): SidebarItem[] {
  const owned = new Set(input.ownedStructureIds);
  const { faction } = input;
  return [
    ...rosterDefs(faction.structures, indexById(input.structures)).flatMap((def) =>
      structureItem(def, input, owned),
    ),
    ...rosterDefs(faction.units, indexById(input.units)).map((def) => unitItem(def, input, owned)),
  ];
}
