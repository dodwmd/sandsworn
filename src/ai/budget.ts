import type { AiSnapshot, EnemyConfig } from "./types";

function costOf(id: string, config: EnemyConfig): number {
  const def = [...config.structures, ...config.units].find((d) => d.id === id);
  return def?.cost ?? 0;
}

export function availableSupplies(snapshot: AiSnapshot, config: EnemyConfig): number {
  const pending = [...snapshot.pendingStructures, ...snapshot.pendingUnits];
  return pending.reduce((left, id) => left - costOf(id, config), snapshot.supplies);
}
