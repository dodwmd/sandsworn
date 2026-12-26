import type { Point } from "./pathfinding";
import type { Grid } from "./terrain";

type Blocked = (x: number, y: number) => boolean;

export function findNearestFree(
  grid: Grid,
  from: Point,
  isBlocked: Blocked,
  maxRadius: number,
): Point | null {
  const isFree = (x: number, y: number): boolean => grid.inBounds(x, y) && !isBlocked(x, y);
  for (let radius = 0; radius <= maxRadius; radius++) {
    const found = firstFreeInRing(from, radius, isFree);
    if (found) return found;
  }
  return null;
}

function firstFreeInRing(center: Point, radius: number, isFree: Blocked): Point | null {
  for (let dy = -radius; dy <= radius; dy++) {
    const y = center.y + dy;
    for (const dx of columnOffsets(radius, Math.abs(dy) === radius)) {
      if (isFree(center.x + dx, y)) return { x: center.x + dx, y };
    }
  }
  return null;
}

function columnOffsets(radius: number, fullRow: boolean): number[] {
  if (radius === 0) return [0];
  if (!fullRow) return [-radius, radius];
  return Array.from({ length: 2 * radius + 1 }, (_, i) => i - radius);
}
