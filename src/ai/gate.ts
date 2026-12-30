import type { AiMemory, AiSnapshot, EnemyConfig } from "./types";

export function isGateOpen(config: EnemyConfig, memory: AiMemory): boolean {
  return config.restraint === undefined || memory.contactTick !== undefined;
}

export function latchContact(
  snapshot: AiSnapshot,
  config: EnemyConfig,
  tick: number,
  memory: AiMemory,
): AiMemory {
  const { restraint } = config;
  if (restraint === undefined || memory.contactTick !== undefined) return memory;
  const triggered = snapshot.engaged || tick >= restraint.fallbackTick;
  return triggered ? { ...memory, contactTick: tick } : memory;
}

export function waveShift(config: EnemyConfig, memory: AiMemory): number {
  if (config.restraint === undefined || memory.contactTick === undefined) return 0;
  const firstTick = config.waves.length === 0 ? 0 : Math.min(...config.waves.map((w) => w.tick));
  return Math.max(0, memory.contactTick - firstTick);
}
