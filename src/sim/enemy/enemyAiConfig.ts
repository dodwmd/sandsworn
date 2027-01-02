import { enemyConfigFromLevel } from "../../ai/enemyConfig";
import type { EnemyConfig } from "../../ai/types";
import type { GameData } from "../../data/loader";
import type { LevelDef } from "../../data/schema";

function listed<T>(table: ReadonlyMap<string, T>, ids: readonly string[], kind: string): T[] {
  return ids.map((id) => {
    const def = table.get(id);
    if (def === undefined) throw new Error(`unknown ${kind} '${id}'`);
    return def;
  });
}

export function enemyConfigFor(data: GameData, level: LevelDef, factionId: string): EnemyConfig {
  const faction = data.factions.get(factionId);
  if (!faction) throw new Error(`unknown faction '${factionId}'`);
  return enemyConfigFromLevel(
    level,
    listed(data.structures, faction.structures, "structure"),
    listed(data.units, faction.units, "unit"),
    factionId,
  );
}
