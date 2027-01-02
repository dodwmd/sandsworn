import type { AlertConfig, AlertInput, StormTiming } from "../../../src/ui/alerts";
import type { WyrmEvent } from "../../../src/ui/wyrmAlerts";

export const config: AlertConfig = { wyrmBannerTicks: 60 };

export const sign = (x: number, y: number): WyrmEvent => ({ type: "wyrmSign", x, y });
export const warning = (x: number, y: number): WyrmEvent => ({ type: "wyrmWarning", x, y });

export function schedule(overrides: Partial<StormTiming> = {}): StormTiming {
  return {
    startTick: 1000,
    warningTicks: 300,
    durationTicks: 400,
    unitDirection: { x: 0, y: -1 },
    ...overrides,
  };
}

export function input(events: readonly WyrmEvent[] = [], alertedCount = 0): AlertInput {
  return { storm: null, events, alertedCount };
}
