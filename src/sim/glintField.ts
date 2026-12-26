import type { Grid } from "./terrain";

function neighbours(grid: Grid, cell: number): number[] {
  const x = cell % grid.width;
  const y = Math.floor(cell / grid.width);
  const found: number[] = [];
  for (let dy = -1; dy <= 1; dy++) {
    for (let dx = -1; dx <= 1; dx++) {
      if (grid.inBounds(x + dx, y + dy)) found.push(grid.idx(x + dx, y + dy));
    }
  }
  return found;
}

export function connectedGlint(grid: Grid, starts: readonly number[]): Set<number> {
  const seen = new Set<number>(starts);
  const queue = [...starts];
  for (const cell of queue) {
    for (const neighbour of neighbours(grid, cell)) {
      if (grid.glints[neighbour] <= 0 || seen.has(neighbour)) continue;
      seen.add(neighbour);
      queue.push(neighbour);
    }
  }
  return seen;
}
