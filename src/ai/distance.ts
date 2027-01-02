import type { Point } from "./types";

export const ARRIVED_TILES = 3;

export function chebyshev(a: Point, b: Point): number {
  return Math.max(Math.abs(a.x - b.x), Math.abs(a.y - b.y));
}

export function hasArrived(unit: Point, target: Point): boolean {
  return chebyshev(unit, target) <= ARRIVED_TILES;
}
