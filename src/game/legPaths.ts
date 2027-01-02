import type { HudLegs } from "./protocol";

export interface LegStop {
  readonly x: number;
  readonly y: number;
  readonly target: number;
  readonly ring: boolean;
}

export interface LegPath {
  readonly unit: number;
  readonly stops: LegStop[];
}

export interface LegPaths {
  readonly paths: LegPath[];
  readonly stopCount: number;
}

const CELL_CENTRE = 0.5;
const CELL_KEY_STRIDE = 65536;

export function buildLegPaths(legs: HudLegs, selected: readonly number[]): LegPaths {
  const wanted = new Set(selected);
  const ringed = new Set<number>();
  const byUnit = new Map<number, LegPath>();
  let stopCount = 0;
  legs.unit.forEach((unit, at) => {
    if (!wanted.has(unit)) return;
    const path = byUnit.get(unit) ?? { unit, stops: [] };
    byUnit.set(unit, path);
    const target = legs.target[at];
    const key = legs.x[at] * CELL_KEY_STRIDE + legs.y[at];
    const ring = target >= 0 || !ringed.has(key);
    ringed.add(key);
    const x = legs.x[at] + CELL_CENTRE;
    const y = legs.y[at] + CELL_CENTRE;
    path.stops.push({ x, y, target, ring });
    stopCount++;
  });
  return { paths: [...byUnit.values()], stopCount };
}
