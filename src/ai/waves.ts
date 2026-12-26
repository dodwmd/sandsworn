import { isBuildOrderDone } from "./buildOrder";
import { countById, takeOne } from "./counts";
import { planUnitQueue } from "./production";
import type {
  AiCommand,
  AiMemory,
  AiSnapshot,
  EnemyConfig,
  OwnedUnit,
  Point,
  WaveConfig,
} from "./types";

function idleUnits(snapshot: AiSnapshot): OwnedUnit[] {
  return snapshot.units.filter((u) => u.activity === "idle");
}

function attackTarget(snapshot: AiSnapshot, config: EnemyConfig): Point {
  const yardDefs = config.structures.filter((s) => s.function === "yard").map((s) => s.id);
  const yard = snapshot.visibleEnemyStructures.find((s) => yardDefs.includes(s.defId));
  return yard ?? config.attackTarget;
}

function pendingWave(config: EnemyConfig, memory: AiMemory): WaveConfig | undefined {
  const ticks = [...new Set(config.waves.map((w) => w.tick))].sort((a, b) => a - b);
  const tick = ticks.at(memory.launchedWaves);
  if (tick === undefined) return undefined;
  const units = config.waves.filter((w) => w.tick === tick).flatMap((w) => w.units);
  return { tick, units };
}

function selectWaveUnits(wantedDefIds: string[], available: OwnedUnit[]): number[] {
  const pool = [...available];
  const ids: number[] = [];
  for (const defId of wantedDefIds) {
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
  memory: AiMemory,
): AiCommand[] {
  const wave = pendingWave(config, memory);
  if (wave === undefined || tick < wave.tick) return [];
  const unitIds = selectWaveUnits(wave.units, idleUnits(snapshot));
  if (unitIds.length === 0) return [];
  const target = attackTarget(snapshot, config);
  return [{ type: "attackMove", unitIds, x: target.x, y: target.y }];
}

export function planWaveStocking(
  snapshot: AiSnapshot,
  config: EnemyConfig,
  memory: AiMemory,
): AiCommand[] {
  const wave = pendingWave(config, memory);
  if (wave === undefined || !isBuildOrderDone(snapshot, config)) return [];
  const have = countById([
    ...idleUnits(snapshot).map((u) => u.defId),
    ...snapshot.pendingUnits.map((p) => p.defId),
  ]);
  const missing = wave.units.find((id) => !takeOne(have, id));
  return missing === undefined ? [] : planUnitQueue(snapshot, config, missing);
}
