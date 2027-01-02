import { enemyBuildOrder, enemyRestraint, enemySurplus, enemyWaves } from "../data/enemyPlan";
import type { LevelDef, StructureDef, UnitDef } from "../data/schema";
import { DEFAULT_WAVE_GRACE_TICKS, NO_SURPLUS } from "./types";
import type { EnemyConfig } from "./types";

export function enemyConfigFromLevel(
  level: LevelDef,
  structures: readonly StructureDef[],
  units: readonly UnitDef[],
  enemyFaction: string,
): EnemyConfig {
  const restraint = enemyRestraint(level, enemyFaction);
  return {
    buildOrder: enemyBuildOrder(level, enemyFaction),
    waves: enemyWaves(level, enemyFaction),
    structures: structures.map(({ id, cost, requires, function: role, produces }) => ({
      id,
      cost,
      requires,
      function: role,
      produces,
    })),
    units: units.map(({ id, cost, class: unitClass }) => ({ id, cost, class: unitClass })),
    attackTarget: level.playerStart,
    surplus: enemySurplus(level, enemyFaction) ?? NO_SURPLUS,
    graceTicks: level.enemy.waveGraceTicks ?? DEFAULT_WAVE_GRACE_TICKS,
    ...(restraint === undefined ? {} : { restraint }),
    ...(level.enemy.response === undefined ? {} : { response: level.enemy.response }),
  };
}
