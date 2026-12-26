import { DEFAULT_WAVE_GRACE_TICKS } from "./types";

export function resolveWaveGraceTicks(enemy: { readonly waveGraceTicks?: number }): number {
  return enemy.waveGraceTicks ?? DEFAULT_WAVE_GRACE_TICKS;
}
