import type { GameData, Report } from "./gameData";
import type { FactionDef, StructureDef, UnitDef } from "./schema";

const PRODUCTION_FUNCTIONS = new Set(["barracks", "factory", "airpad"]);

function structureCounts(
  faction: FactionDef,
  owned: ReadonlySet<string>,
  s: StructureDef,
): boolean {
  const ownedHere = s.factionOnly === undefined || s.factionOnly === faction.id;
  return ownedHere && s.requires.every((id) => owned.has(id));
}

function buildableStructures(data: GameData, faction: FactionDef): StructureDef[] {
  const owned = new Set(faction.structures);
  return faction.structures
    .map((id) => data.structures.get(id))
    .filter((s): s is StructureDef => s !== undefined && structureCounts(faction, owned, s));
}

function hasStructureWhere(
  data: GameData,
  faction: FactionDef,
  test: (structure: StructureDef) => boolean,
): boolean {
  return buildableStructures(data, faction).some(test);
}

function isProducedFor(data: GameData, faction: FactionDef, unit: UnitDef): boolean {
  const builders = buildableStructures(data, faction);
  const builderIds = new Set(builders.map((s) => s.id));
  return (
    unit.producedBy.some((id) => builderIds.has(id)) ||
    builders.some((s) => s.produces.some((id) => id === unit.id))
  );
}

function hasHarvester(data: GameData, faction: FactionDef): boolean {
  return faction.units.some((id) => {
    const unit = data.units.get(id);
    return (
      unit?.class === "harvester" &&
      unit.harvest !== undefined &&
      isProducedFor(data, faction, unit)
    );
  });
}

export function checkFactionCapabilities(
  data: GameData,
  factions: FactionDef[],
  report: Report,
): void {
  const needs: [string, (f: FactionDef) => boolean][] = [
    ["build a refinery", (f) => hasStructureWhere(data, f, (s) => s.function === "refinery")],
    [
      "build a production structure",
      (f) => hasStructureWhere(data, f, (s) => PRODUCTION_FUNCTIONS.has(s.function)),
    ],
    ["build a turret", (f) => hasStructureWhere(data, f, (s) => s.function === "turret")],
    ["field a harvester", (f) => hasHarvester(data, f)],
  ];
  factions.forEach((faction, i) => {
    for (const [action, satisfied] of needs) {
      if (!satisfied(faction)) report(`factions[${String(i)}] '${faction.id}': cannot ${action}`);
    }
  });
}
