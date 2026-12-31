import type { LevelDef } from "../data/schema";
import { layStartingSlabs } from "../sim/startingSlabs";
import { Grid } from "../sim/terrain";

export interface LevelTerrain {
  readonly width: number;
  readonly height: number;
  readonly terrain: Uint8Array;
  readonly slab: Uint8Array;
}

export function levelGrid(level: Pick<LevelDef, "map">): Grid {
  const { map } = level;
  if (!("tiles" in map)) throw new Error("level map has no explicit tiles to draw");
  const grid = new Grid(map.width, map.height);
  map.tiles.forEach((tile, index) => {
    grid.setTerrain(index % map.width, Math.floor(index / map.width), tile);
  });
  return grid;
}

export function levelTerrain(level: Pick<LevelDef, "map" | "startingSlabs">): LevelTerrain {
  const grid = levelGrid(level);
  layStartingSlabs(grid, level.startingSlabs);
  return { width: grid.width, height: grid.height, terrain: grid.terrains, slab: grid.slabs };
}
