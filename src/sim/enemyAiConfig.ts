import { enemyConfigFromLevel } from "../ai/enemyConfig";
import type { EnemyConfig } from "../ai/types";
import type { GameData } from "../data/loader";
import type { LevelDef } from "../data/schema";

function listedIn<T extends { id: string }>(table: ReadonlyMap<string, T>, ids: string[]): T[] {
  return [...table.values()].filter((def) => ids.includes(def.id));
}

export function enemyConfigFor(data: GameData, level: LevelDef, factionId: string): EnemyConfig {
  const faction = data.factions.get(factionId);
  if (!faction) throw new Error(`unknown faction '${factionId}'`);
  return enemyConfigFromLevel(
    level,
    listedIn(data.structures, faction.structures),
    listedIn(data.units, faction.units),
    factionId,
  );
}
