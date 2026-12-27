import type { Point } from "./pathfinding";
import type { Grid } from "./terrain";

const STEPS: readonly (readonly [number, number])[] = [
  [0, -1],
  [1, 0],
  [0, 1],
  [-1, 0],
];

function spread(grid: Grid, labels: Int32Array, start: number, label: number): void {
  const queue = [start];
  labels[start] = label;
  for (const index of queue) {
    const x = index % grid.width;
    const y = Math.floor(index / grid.width);
    for (const [dx, dy] of STEPS) {
      if (!grid.inBounds(x + dx, y + dy)) continue;
      const next = grid.idx(x + dx, y + dy);
      if (labels[next] !== 0) continue;
      labels[next] = label;
      queue.push(next);
    }
  }
}

export function labelRegions(grid: Grid, isBlocked: (index: number) => boolean): Int32Array {
  const labels = new Int32Array(grid.width * grid.height);
  for (let index = 0; index < labels.length; index++) if (isBlocked(index)) labels[index] = -1;
  let label = 0;
  for (let index = 0; index < labels.length; index++) {
    if (labels[index] === 0) spread(grid, labels, index, ++label);
  }
  return labels;
}

export function regionsAround(grid: Grid, labels: Int32Array, tile: Point): Set<number> {
  const regions = new Set<number>();
  if (!grid.inBounds(tile.x, tile.y)) return regions;
  const around = [[0, 0] as const, ...STEPS];
  for (const [dx, dy] of around) {
    if (!grid.inBounds(tile.x + dx, tile.y + dy)) continue;
    const label = labels[grid.idx(tile.x + dx, tile.y + dy)];
    if (label > 0) regions.add(label);
  }
  return regions;
}
