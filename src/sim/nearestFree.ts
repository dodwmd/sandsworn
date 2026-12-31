import type { Point } from "./pathfinding";
import type { Grid } from "./terrain";

type Blocked = (x: number, y: number) => boolean;

export function findNearestFree(
  grid: Grid,
  from: Point,
  isBlocked: Blocked,
  maxRadius: number,
): Point | null {
  if (!Number.isInteger(from.x) || !Number.isInteger(from.y)) return null;
  if (!grid.inBounds(from.x, from.y)) return null;
  const limit = Math.min(maxRadius, farthestEdgeDistance(grid, from));
  for (let radius = 0; radius <= limit; radius++) {
    const found = firstFreeInRing(grid, from, radius, isBlocked);
    if (found) return found;
  }
  return null;
}

export function claimNearestFree(
  grid: Grid,
  from: Point,
  occupied: Set<number>,
  maxRadius: number,
): Point | null {
  const spot = findNearestFree(grid, from, (x, y) => occupied.has(grid.idx(x, y)), maxRadius);
  if (spot) occupied.add(grid.idx(spot.x, spot.y));
  return spot;
}

function farthestEdgeDistance(grid: Grid, from: Point): number {
  return Math.max(from.x, grid.width - 1 - from.x, from.y, grid.height - 1 - from.y);
}

function firstFreeInRing(
  grid: Grid,
  center: Point,
  radius: number,
  isBlocked: Blocked,
): Point | null {
  const top = Math.max(0, center.y - radius);
  const bottom = Math.min(grid.height - 1, center.y + radius);
  for (let y = top; y <= bottom; y++) {
    const fullRow = Math.abs(y - center.y) === radius;
    for (const x of ringColumns(grid, center.x, radius, fullRow)) {
      if (!isBlocked(x, y)) return { x, y };
    }
  }
  return null;
}

function ringColumns(grid: Grid, centerX: number, radius: number, fullRow: boolean): number[] {
  const left = centerX - radius;
  const right = centerX + radius;
  if (!fullRow) return [left, right].filter((x) => x >= 0 && x < grid.width);
  const first = Math.max(0, left);
  const last = Math.min(grid.width - 1, right);
  return Array.from({ length: last - first + 1 }, (_, i) => first + i);
}
