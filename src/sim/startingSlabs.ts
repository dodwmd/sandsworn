import type { LevelDef } from "../data/schema";
import { canPlaceSlab } from "./placement";
import type { Grid } from "./terrain";

type Slab = LevelDef["startingSlabs"][number];

const SLAB_PROBLEMS = {
  outOfBounds: "is off the map",
  notRock: "is not on rock",
  alreadySlab: "overlaps another slab",
} as const;

function layTile(grid: Grid, slab: Slab, x: number, y: number): void {
  const verdict = canPlaceSlab(grid, x, y);
  if (!verdict.ok) {
    throw new Error(`starting slab ${slab.x},${slab.y} ${SLAB_PROBLEMS[verdict.reason]}`);
  }
  grid.setSlab(x, y, true);
}

function laySlab(grid: Grid, slab: Slab): void {
  for (let y = slab.y; y < slab.y + slab.h; y++) {
    for (let x = slab.x; x < slab.x + slab.w; x++) layTile(grid, slab, x, y);
  }
}

export function layStartingSlabs(grid: Grid, slabs: readonly Slab[]): void {
  for (const slab of slabs) laySlab(grid, slab);
}
