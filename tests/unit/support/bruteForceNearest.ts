import type { Point } from "../../../src/sim/pathfinding";
import type { Grid } from "../../../src/sim/terrain";

type Blocked = (x: number, y: number) => boolean;

export interface Query {
  from: Point;
  radius: number;
}

export function seededRandom(seed: number): () => number {
  let state = seed;
  return () => {
    state = (state * 1103515245 + 12345) % 2147483648;
    return state / 2147483648;
  };
}

export function allQueries(width: number, height: number): Query[] {
  const queries: Query[] = [];
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      for (let radius = 0; radius <= Math.max(width, height) + 3; radius++) {
        queries.push({ from: { x, y }, radius });
      }
    }
  }
  return queries;
}

function cellsByRowMajor(grid: Grid): Point[] {
  return Array.from({ length: grid.width * grid.height }, (_, i) => ({
    x: i % grid.width,
    y: Math.floor(i / grid.width),
  }));
}

export function bruteForceNearest(
  grid: Grid,
  from: Point,
  isBlocked: Blocked,
  maxRadius: number,
): Point | null {
  const cells = cellsByRowMajor(grid);
  for (let radius = 0; radius <= maxRadius; radius++) {
    const found = cells.find(
      (c) =>
        Math.max(Math.abs(c.x - from.x), Math.abs(c.y - from.y)) === radius && !isBlocked(c.x, c.y),
    );
    if (found) return found;
  }
  return null;
}
