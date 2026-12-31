import { Grid } from "../sim/terrain";
import type { LevelTerrain } from "./levelTerrain";

export function levelGrid(level: LevelTerrain, laid: Iterable<number> = []): Grid {
  const grid = new Grid(level.width, level.height);
  grid.terrains.set(level.terrain);
  grid.slabs.set(level.slab);
  for (const index of laid) grid.slabs[index] = 1;
  return grid;
}
