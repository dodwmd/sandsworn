import type { AiMemory, AiSnapshot, EnemyConfig, RestraintConfig } from "./types";

export function isGateOpen(config: EnemyConfig, memory: AiMemory): boolean {
  return config.restraint === undefined || memory.contactTick !== undefined;
}

function withinSight(snapshot: AiSnapshot, restraint: RestraintConfig): boolean {
  return snapshot.visibleHostileUnits.some((hostile) =>
    snapshot.structures.some(
      (own) =>
        Math.max(Math.abs(hostile.x - own.x), Math.abs(hostile.y - own.y)) <= restraint.sightRadius,
    ),
  );
}

function isTriggered(snapshot: AiSnapshot, restraint: RestraintConfig, tick: number): boolean {
  return snapshot.engaged || tick >= restraint.fallbackTick || withinSight(snapshot, restraint);
}

export function latchContact(
  snapshot: AiSnapshot,
  config: EnemyConfig,
  tick: number,
  memory: AiMemory,
): AiMemory {
  const { restraint } = config;
  if (restraint === undefined || memory.contactTick !== undefined) return memory;
  return isTriggered(snapshot, restraint, tick) ? { ...memory, contactTick: tick } : memory;
}

export function waveShift(config: EnemyConfig, memory: AiMemory): number {
  if (config.restraint === undefined || memory.contactTick === undefined) return 0;
  const firstTick = config.waves.length === 0 ? 0 : Math.min(...config.waves.map((w) => w.tick));
  return Math.max(0, memory.contactTick - firstTick);
}
