import type { LevelTerrain } from "../../../src/game/levelTerrain";

export const MAP_SIZE = 10;
export const PIXELS_PER_CELL = 10;

export interface Pixel {
  readonly sx: number;
  readonly sy: number;
}

export function levelWithSlab(): LevelTerrain {
  const slab = new Uint8Array(MAP_SIZE * MAP_SIZE);
  for (let y = 2; y < 6; y++) for (let x = 2; x < 6; x++) slab[y * MAP_SIZE + x] = 1;
  const terrain = new Uint8Array(MAP_SIZE * MAP_SIZE).fill(1);
  return { width: MAP_SIZE, height: MAP_SIZE, terrain, slab };
}

export const over = (x: number, y: number): Pixel => ({
  sx: x * PIXELS_PER_CELL + 1,
  sy: y * PIXELS_PER_CELL + 1,
});
