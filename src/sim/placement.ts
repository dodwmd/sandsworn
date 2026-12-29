import type { Grid } from "./terrain";

type SlabRejection = "outOfBounds" | "notRock" | "alreadySlab";
type SlabBuildRejection = SlabRejection | "notAdjacent";
type StructureRejection = "outOfBounds" | "noSlab" | "occupied";

export type SlabResult =
  { readonly ok: true } | { readonly ok: false; readonly reason: SlabRejection };

export type SlabBuildResult =
  { readonly ok: true } | { readonly ok: false; readonly reason: SlabBuildRejection };

export type StructureResult =
  | { readonly ok: true }
  | {
      readonly ok: false;
      readonly reason: StructureRejection;
      readonly tiles: readonly number[];
    };

export interface Footprint {
  readonly x: number;
  readonly y: number;
  readonly w: number;
  readonly h: number;
}

const PLACEABLE_SLAB: SlabResult = { ok: true };
const PLACEABLE: StructureResult = { ok: true };

function slabRejection(grid: Grid, x: number, y: number): SlabRejection | undefined {
  if (!grid.inBounds(x, y)) return "outOfBounds";
  if (grid.terrain(x, y) !== "rock") return "notRock";
  if (grid.slab(x, y)) return "alreadySlab";
  return undefined;
}

export function canPlaceSlab(grid: Grid, x: number, y: number): SlabResult {
  const reason = slabRejection(grid, x, y);
  return reason === undefined ? PLACEABLE_SLAB : { ok: false, reason };
}

const NEIGHBOURS = [
  [1, 0],
  [-1, 0],
  [0, 1],
  [0, -1],
] as const;

function touchesSlab(grid: Grid, x: number, y: number): boolean {
  return NEIGHBOURS.some(([dx, dy]) => grid.inBounds(x + dx, y + dy) && grid.slab(x + dx, y + dy));
}

export function canBuildSlab(grid: Grid, x: number, y: number): SlabBuildResult {
  const verdict = canPlaceSlab(grid, x, y);
  if (!verdict.ok) return verdict;
  return touchesSlab(grid, x, y) ? PLACEABLE_SLAB : { ok: false, reason: "notAdjacent" };
}

function footprintInBounds(grid: Grid, f: Footprint): boolean {
  return (
    f.w >= 1 && f.h >= 1 && grid.inBounds(f.x, f.y) && grid.inBounds(f.x + f.w - 1, f.y + f.h - 1)
  );
}

function offendingTiles(
  grid: Grid,
  f: Footprint,
  isOccupied: (tileIndex: number) => boolean,
): number[] {
  const tiles: number[] = [];
  for (let ty = f.y; ty < f.y + f.h; ty++) {
    for (let tx = f.x; tx < f.x + f.w; tx++) {
      const index = grid.idx(tx, ty);
      if (grid.slabs[index] === 0 || isOccupied(index)) tiles.push(index);
    }
  }
  return tiles;
}

function reject(reason: StructureRejection, tiles: readonly number[]): StructureResult {
  return { ok: false, reason, tiles };
}

export function canPlaceStructure(
  grid: Grid,
  footprint: Footprint,
  isOccupied: (tileIndex: number) => boolean,
): StructureResult {
  if (!footprintInBounds(grid, footprint)) return reject("outOfBounds", []);
  const tiles = offendingTiles(grid, footprint, isOccupied);
  if (tiles.length === 0) return PLACEABLE;
  const missingSlab = tiles.some((index) => grid.slabs[index] === 0);
  return reject(missingSlab ? "noSlab" : "occupied", tiles);
}
