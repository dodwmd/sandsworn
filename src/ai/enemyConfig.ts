import type { LevelDef, StructureDef, UnitDef } from "../data/schema";
import { DEFAULT_WAVE_GRACE_TICKS } from "./types";
import type { EnemyConfig } from "./types";

export function enemyConfigFromLevel(
  level: LevelDef,
  structures: readonly StructureDef[],
  units: readonly UnitDef[],
): EnemyConfig {
  return {
    buildOrder: level.enemy.buildOrder,
    waves: level.enemy.waves,
    structures: structures.map(({ id, cost, requires, function: role, produces }) => ({
      id,
      cost,
      requires,
      function: role,
      produces,
    })),
    units: units.map(({ id, cost, class: unitClass }) => ({ id, cost, class: unitClass })),
    attackTarget: level.playerStart,
    graceTicks: level.enemy.waveGraceTicks ?? DEFAULT_WAVE_GRACE_TICKS,
  };
}
