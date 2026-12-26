import { isBuildOrderDone } from "./buildOrder";
import { countById, takeOne } from "./counts";
import { planUnitQueue } from "./production";
import type { AiCommand, AiSnapshot, EnemyConfig, OwnedUnit, Point, WaveConfig } from "./types";

function isCombat(unit: OwnedUnit, config: EnemyConfig): boolean {
  const def = config.units.find((u) => u.id === unit.defId);
  return def?.weapon !== undefined;
}

function idleCombatUnits(snapshot: AiSnapshot, config: EnemyConfig): OwnedUnit[] {
  return snapshot.units.filter((u) => u.activity === "idle" && isCombat(u, config));
}

function attackTarget(snapshot: AiSnapshot, config: EnemyConfig): Point {
  const yardDefs = config.structures.filter((s) => s.function === "yard").map((s) => s.id);
  const yard = snapshot.visibleEnemyStructures.find((s) => yardDefs.includes(s.defId));
  return yard ?? config.attackTarget;
}

function selectWaveUnits(wave: WaveConfig, available: OwnedUnit[]): number[] {
  const pool = [...available];
  const ids: number[] = [];
  for (const defId of wave.units) {
    const index = pool.findIndex((u) => u.defId === defId);
    if (index < 0) continue;
    ids.push(...pool.splice(index, 1).map((u) => u.id));
  }
  return ids;
}

export function planWaveLaunch(
  snapshot: AiSnapshot,
  config: EnemyConfig,
  tick: number,
): AiCommand[] {
  const wave = config.waves.find((w) => w.tick === tick);
  if (wave === undefined) return [];
  const unitIds = selectWaveUnits(wave, idleCombatUnits(snapshot, config));
  if (unitIds.length === 0) return [];
  const target = attackTarget(snapshot, config);
  return [{ type: "attackMove", unitIds, x: target.x, y: target.y }];
}

function nextWave(config: EnemyConfig, tick: number): WaveConfig | undefined {
  return config.waves.filter((w) => w.tick >= tick).sort((a, b) => a.tick - b.tick)[0];
}

export function planWaveStocking(
  snapshot: AiSnapshot,
  config: EnemyConfig,
  tick: number,
): AiCommand[] {
  const wave = nextWave(config, tick);
  if (wave === undefined || !isBuildOrderDone(snapshot, config)) return [];
  const have = countById([
    ...idleCombatUnits(snapshot, config).map((u) => u.defId),
    ...snapshot.pendingUnits,
  ]);
  const missing = wave.units.find((id) => !takeOne(have, id));
  return missing === undefined ? [] : planUnitQueue(snapshot, config, missing);
}
