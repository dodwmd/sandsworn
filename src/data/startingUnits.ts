import type { GameData } from "./gameData";
import type { FactionDef, StartingUnit, StartingUnitRole, UnitDef } from "./schema";

const ROLE_CLASS = { harvester: "harvester", trooper: "infantry" } as const;

function unitsOf(data: GameData, faction: FactionDef): UnitDef[] {
  return faction.units.flatMap((id) => data.units.get(id) ?? []);
}

export function unitForRole(
  data: GameData,
  faction: FactionDef,
  role: StartingUnitRole,
): UnitDef | undefined {
  return unitsOf(data, faction).find((unit) => unit.class === ROLE_CLASS[role]);
}

export function resolveStartingUnit(
  data: GameData,
  faction: FactionDef,
  entry: StartingUnit,
): UnitDef | undefined {
  if ("role" in entry) return unitForRole(data, faction, entry.role);
  return unitsOf(data, faction).find((unit) => unit.id === entry.unit);
}
