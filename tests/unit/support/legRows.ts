import type { HudLegs } from "../../../src/game/protocol";

export interface LegRow {
  readonly unit: number;
  readonly x: number;
  readonly y: number;
  readonly target: number;
}

export const NO_LEGS: HudLegs = {
  unit: new Int32Array(0),
  x: new Int32Array(0),
  y: new Int32Array(0),
  target: new Int32Array(0),
};

export function legRows(legs: HudLegs): LegRow[] {
  return Array.from(legs.unit, (unit, at) => ({
    unit,
    x: legs.x[at],
    y: legs.y[at],
    target: legs.target[at],
  }));
}

export function legColumns(rows: readonly LegRow[]): HudLegs {
  return {
    unit: Int32Array.from(rows, (row) => row.unit),
    x: Int32Array.from(rows, (row) => row.x),
    y: Int32Array.from(rows, (row) => row.y),
    target: Int32Array.from(rows, (row) => row.target),
  };
}

export const groundLeg = (unit: number, x: number, y: number): LegRow => ({
  unit,
  x,
  y,
  target: -1,
});
