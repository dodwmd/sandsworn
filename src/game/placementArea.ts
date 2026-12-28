import type { PlacementArea } from "../render/ghost";
import { EntityKind } from "../sim/defs";
import { isFlierClass } from "../sim/fliers";
import { canPlaceStructure, type Footprint } from "../sim/placement";
import { Grid } from "../sim/terrain";
import type { LevelTerrain } from "./levelTerrain";
import type { SnapshotMessage } from "./protocol";
import type { ShapeResolver } from "./shapeResolver";
import type { UnitDefLookup } from "./unitDefLookup";

export interface OccupancyView {
  readonly snapshot: SnapshotMessage;
  readonly shapeOf: ShapeResolver;
  readonly unitDefOf: UnitDefLookup;
}

interface Size {
  readonly w: number;
  readonly h: number;
}

function slabGrid(level: LevelTerrain): Grid {
  const grid = new Grid(level.width, level.height);
  grid.slabs.set(level.slab);
  return grid;
}

function claim(grid: Grid, tiles: Set<number>, body: Footprint): void {
  for (let y = body.y; y < body.y + body.h; y++) {
    for (let x = body.x; x < body.x + body.w; x++) {
      if (grid.inBounds(x, y)) tiles.add(grid.idx(x, y));
    }
  }
}

const ONE_TILE: Size = { w: 1, h: 1 };

function bodySize(view: OccupancyView, row: number): Size | undefined {
  const { def, kind } = view.snapshot.entities;
  if (kind[row] === EntityKind.structure) return view.shapeOf(def[row], kind[row]).footprint;
  const unit = view.unitDefOf(def[row], kind[row]);
  return unit && !isFlierClass(unit.class) ? ONE_TILE : undefined;
}

function occupiedTiles(grid: Grid, view: OccupancyView): Set<number> {
  const tiles = new Set<number>();
  const { x, y } = view.snapshot.entities;
  view.snapshot.entities.id.forEach((_, row) => {
    const size = bodySize(view, row);
    if (size) claim(grid, tiles, { x: Math.floor(x[row]), y: Math.floor(y[row]), ...size });
  });
  return tiles;
}

export function placementAreaOf(level: LevelTerrain, view: OccupancyView): PlacementArea {
  const grid = slabGrid(level);
  const occupied = occupiedTiles(grid, view);
  return {
    width: level.width,
    height: level.height,
    isValid: (x, y) => canPlaceStructure(grid, { x, y, ...ONE_TILE }, (i) => occupied.has(i)).ok,
  };
}
