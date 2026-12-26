import type { GameData } from "../../../src/data/loader";
import type { LevelDef } from "../../../src/data/schema";

export function requireLevel(data: GameData, id: string): LevelDef {
  const level = data.levels.get(id);
  if (!level) throw new Error(`${id} missing from shipped data`);
  return level;
}

export function withUnitBuildTime(data: GameData, unitId: string, buildTime: number): GameData {
  const unit = data.units.get(unitId);
  if (!unit) throw new Error(`${unitId} missing from shipped data`);
  return { ...data, units: new Map(data.units).set(unitId, { ...unit, buildTime }) };
}
