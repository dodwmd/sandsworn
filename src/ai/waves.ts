import { isBuildOrderDone } from "./buildOrder";
import { countById, takeOne } from "./counts";
import { planUnitQueue } from "./production";
import type { AiCommand, AiSnapshot, EnemyConfig, OwnedUnit, Point } from "./types";

function idleUnits(snapshot: AiSnapshot): OwnedUnit[] {
  return snapshot.units.filter((u) => u.activity === "idle");
}

function attackTarget(snapshot: AiSnapshot, config: EnemyConfig): Point {
  const yardDefs = config.structures.filter((s) => s.function === "yard").map((s) => s.id);
  const yard = snapshot.visibleEnemyStructures.find((s) => yardDefs.includes(s.defId));
  return yard ?? config.attackTarget;
}

function composition(config: EnemyConfig, waveTick: number): string[] {
  return config.waves.filter((w) => w.tick === waveTick).flatMap((w) => w.units);
}

function activeWaveUnits(config: EnemyConfig, tick: number): string[] {
  const started = config.waves.map((w) => w.tick).filter((t) => t <= tick);
  return started.length === 0 ? [] : composition(config, Math.max(...started));
}

function nextWaveUnits(config: EnemyConfig, tick: number): string[] {
  const upcoming = config.waves.map((w) => w.tick).filter((t) => t > tick);
  return upcoming.length === 0 ? [] : composition(config, Math.min(...upcoming));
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
): AiCommand[] {
  const unitIds = selectWaveUnits(activeWaveUnits(config, tick), idleUnits(snapshot));
  if (unitIds.length === 0) return [];
  const target = attackTarget(snapshot, config);
  return [{ type: "attackMove", unitIds, x: target.x, y: target.y }];
}

export function planWaveStocking(
  snapshot: AiSnapshot,
  config: EnemyConfig,
  tick: number,
): AiCommand[] {
  if (!isBuildOrderDone(snapshot, config)) return [];
  const have = countById([...idleUnits(snapshot).map((u) => u.defId), ...snapshot.pendingUnits]);
  const missing = nextWaveUnits(config, tick).find((id) => !takeOne(have, id));
  return missing === undefined ? [] : planUnitQueue(snapshot, config, missing);
}
