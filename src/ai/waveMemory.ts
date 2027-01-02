import type { AiMemory, AiSnapshot, EnemyConfig, OwnedUnit, WaveMemory } from "./types";

export function trackLaunch(
  memory: AiMemory,
  config: EnemyConfig,
  snapshot: AiSnapshot,
  unitIds: readonly number[],
): AiMemory {
  if (config.response === undefined) return memory;
  const units = snapshot.units
    .filter((u) => unitIds.includes(u.id))
    .map(({ id, defId }) => ({ id, defId }));
  return { ...memory, wave: { units, size: units.length, spent: false, patrolStep: 0 } };
}

export function survivorsOf(snapshot: AiSnapshot, wave: WaveMemory): OwnedUnit[] {
  return snapshot.units.filter((u) => wave.units.some((w) => w.id === u.id && w.defId === u.defId));
}

export function isLossPastThreshold(wave: WaveMemory, survivors: number, percent: number): boolean {
  return (wave.size - survivors) * 100 > percent * wave.size;
}
