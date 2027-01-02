import type { AlertConfig, AlertInput, StormTiming } from "../../../src/ui/alerts";
import type { AudioEvent } from "../../../src/ui/audioEvents";

export const config: AlertConfig = { wyrmBannerTicks: 60, minimapPingTicks: 90 };

export const sign = (x: number, y: number): AudioEvent => ({ type: "wyrmSign", x, y });
export const warning = (x: number, y: number): AudioEvent => ({ type: "wyrmWarning", x, y });

export function schedule(overrides: Partial<StormTiming> = {}): StormTiming {
  return {
    startTick: 1000,
    warningTicks: 300,
    durationTicks: 400,
    unitDirection: { x: 0, y: -1 },
    ...overrides,
  };
}

export function input(events: readonly AudioEvent[] = [], alertedCount = 0): AlertInput {
  return { storm: null, events, alertedCount };
}
