import type { LevelDef } from "../data/schema";
import { Grid } from "../sim/terrain";

export interface LevelTerrain {
  readonly width: number;
  readonly height: number;
  readonly terrain: Uint8Array;
  readonly slab: Uint8Array;
}

export function levelTerrain(map: LevelDef["map"]): LevelTerrain {
  if (!("tiles" in map)) throw new Error("level map has no explicit tiles to draw");
  const grid = new Grid(map.width, map.height);
  map.tiles.forEach((tile, index) => {
    grid.setTerrain(index % map.width, Math.floor(index / map.width), tile);
  });
  return { width: map.width, height: map.height, terrain: grid.terrains, slab: grid.slabs };
}
