import type { GameData } from "./gameData";
import type { FactionDef, StartingUnit, UnitDef } from "./schema";

const ROLE_CLASS = { harvester: "harvester", trooper: "infantry" } as const;

export interface UnitLookup<T> {
  get(id: string): T | undefined;
  def(item: T): UnitDef;
}

export function describeUnfielded(faction: FactionDef, entry: StartingUnit): string {
  const named = "role" in entry ? `role '${entry.role}'` : `unit '${entry.unit}'`;
  return `faction '${faction.id}' cannot field starting ${named}`;
}

export function resolveStartingUnitWith<T>(
  lookup: UnitLookup<T>,
  faction: FactionDef,
  entry: StartingUnit,
): T | undefined {
  const fielded = faction.units
    .map((id) => lookup.get(id))
    .filter((item): item is T => item !== undefined);
  if ("role" in entry) {
    return fielded.find((item) => lookup.def(item).class === ROLE_CLASS[entry.role]);
  }
  return fielded.find((item) => lookup.def(item).id === entry.unit);
}

export function resolveStartingUnit(
  data: GameData,
  faction: FactionDef,
  entry: StartingUnit,
): UnitDef | undefined {
  const lookup = { get: (id: string) => data.units.get(id), def: (unit: UnitDef) => unit };
  return resolveStartingUnitWith(lookup, faction, entry);
}
