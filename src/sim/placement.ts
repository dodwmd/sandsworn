import type { Grid } from "./terrain";

type SlabRejection = "outOfBounds" | "notRock" | "alreadySlab";
type StructureRejection = "outOfBounds" | "noSlab" | "occupied";

export interface SlabResult {
  readonly ok: boolean;
  readonly reason?: SlabRejection;
}

export interface StructureResult {
  readonly ok: boolean;
  readonly reason?: StructureRejection;
  readonly tiles?: readonly number[];
}

export interface Footprint {
  readonly x: number;
  readonly y: number;
  readonly w: number;
  readonly h: number;
}

const OK = { ok: true } as const;

function slabRejection(grid: Grid, x: number, y: number): SlabRejection | undefined {
  if (!grid.inBounds(x, y)) return "outOfBounds";
  if (grid.terrain(x, y) !== "rock") return "notRock";
  if (grid.slab(x, y)) return "alreadySlab";
  return undefined;
}

export function canPlaceSlab(grid: Grid, x: number, y: number): SlabResult {
  const reason = slabRejection(grid, x, y);
  return reason === undefined ? OK : { ok: false, reason };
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
): { tiles: number[]; missingSlab: boolean } {
  const tiles: number[] = [];
  let missingSlab = false;
  for (let ty = f.y; ty < f.y + f.h; ty++) {
    for (let tx = f.x; tx < f.x + f.w; tx++) {
      const slabbed = grid.slab(tx, ty);
      if (!slabbed) missingSlab = true;
      if (!slabbed || isOccupied(grid.idx(tx, ty))) tiles.push(grid.idx(tx, ty));
    }
  }
  return { tiles, missingSlab };
}

export function canPlaceStructure(
  grid: Grid,
  footprint: Footprint,
  isOccupied: (tileIndex: number) => boolean,
): StructureResult {
  if (!footprintInBounds(grid, footprint)) {
    return { ok: false, reason: "outOfBounds", tiles: [] };
  }
  const { tiles, missingSlab } = offendingTiles(grid, footprint, isOccupied);
  if (tiles.length === 0) return OK;
  return { ok: false, reason: missingSlab ? "noSlab" : "occupied", tiles };
}
