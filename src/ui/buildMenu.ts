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

type Buildable = StructureDef | UnitDef;

function indexById<T extends Buildable>(defs: readonly T[]): Map<string, T> {
  return new Map(defs.map((def) => [def.id, def]));
}

function isStructure(def: Buildable): def is StructureDef {
  return "requires" in def;
}

function prerequisitesMet(def: Buildable, owned: ReadonlySet<string>): boolean {
  if (isStructure(def)) return def.requires.every((id) => owned.has(id));
  return def.producedBy.length === 0 || def.producedBy.some((id) => owned.has(id));
}

function progressOf(
  id: string,
  progress: ReadonlyMap<string, number> | undefined,
): number | undefined {
  const value = progress?.get(id);
  if (value === undefined || Number.isNaN(value)) return undefined;
  return Math.min(Math.max(value, 0), 1);
}

function toItem(def: Buildable, input: BuildMenuInput, owned: ReadonlySet<string>): SidebarItem {
  const item: SidebarItem = {
    id: def.id,
    name: def.name,
    cost: def.cost,
    enabled: prerequisitesMet(def, owned) && input.supplies >= def.cost,
  };
  const progress = progressOf(def.id, input.progress);
  if (progress !== undefined) item.progress = progress;
  return item;
}

function availableToFaction(def: Buildable, factionId: string): boolean {
  return !isStructure(def) || def.factionOnly === undefined || def.factionOnly === factionId;
}

function rosterDefs(ids: readonly string[], defs: ReadonlyMap<string, Buildable>): Buildable[] {
  return ids.flatMap((id) => defs.get(id) ?? []);
}

export function buildMenuItems(input: BuildMenuInput): SidebarItem[] {
  const owned = new Set(input.ownedStructureIds);
  const { faction } = input;
  const roster = [
    ...rosterDefs(faction.structures, indexById(input.structures)),
    ...rosterDefs(faction.units, indexById(input.units)),
  ];
  return roster
    .filter((def) => availableToFaction(def, faction.id))
    .map((def) => toItem(def, input, owned));
}
