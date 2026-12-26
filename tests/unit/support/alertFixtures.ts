import type { AlertConfig, AlertInput, Point, StormTiming } from "../../../src/ui/alerts";

export const config: AlertConfig = { warnDistance: 10, wyrmBannerTicks: 60 };

export const at = (id: number, x: number, y: number): Point => ({ id, x, y });

export function schedule(overrides: Partial<StormTiming> = {}): StormTiming {
  return {
    startTick: 1000,
    warningTicks: 300,
    durationTicks: 400,
    unitDirection: { x: 0, y: -1 },
    ...overrides,
  };
}

export function input(wyrmX: number | null, overrides: Partial<AlertInput> = {}): AlertInput {
  return {
    storm: null,
    wyrms: wyrmX === null ? [] : [at(7, wyrmX, 0)],
    ownUnits: [at(1, 0, 0)],
    ...overrides,
  };
}
