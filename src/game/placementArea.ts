import type { PlacementArea } from "../render/ghost";
import { EntityKind, type DefLookup } from "../sim/defs";
import { isFlierClass } from "../sim/fliers";
import { canBuildSlab, type Footprint } from "../sim/placement";
import { judgePlacement, type PlacementBoard } from "../sim/placementJudge";
import { Grid } from "../sim/terrain";
import type { LevelTerrain } from "./levelTerrain";
import { ownerFromWire, type SnapshotMessage } from "./protocol";
import type { UnitDefLookup } from "./unitDefLookup";

export interface OccupancyView {
  readonly snapshot: SnapshotMessage;
  readonly defs: DefLookup;
  readonly unitDefOf: UnitDefLookup;
}

interface Size {
  readonly w: number;
  readonly h: number;
}

function slabGrid(level: LevelTerrain): Grid {
  const grid = new Grid(level.width, level.height);
  grid.terrains.set(level.terrain);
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

function isFlierRow(view: OccupancyView, row: number): boolean {
  const { def, kind } = view.snapshot.entities;
  const unit = view.unitDefOf(def[row], kind[row]);
  return unit !== undefined && isFlierClass(unit.class);
}

function flierSpots(view: OccupancyView): Set<string> {
  const { x, y, id } = view.snapshot.entities;
  const spots = new Set<string>();
  id.forEach((_, row) => {
    if (isFlierRow(view, row)) spots.add(`${String(x[row])},${String(y[row])}`);
  });
  return spots;
}

function groundSize(view: OccupancyView, row: number, flying: Set<string>): Size | undefined {
  const { def, kind, x, y } = view.snapshot.entities;
  if (kind[row] === EntityKind.structure) return view.defs.structureAt(def[row])?.footprint;
  const unit = view.unitDefOf(def[row], kind[row]);
  if (!unit || isFlierClass(unit.class)) return undefined;
  const carried = flying.has(`${String(x[row])},${String(y[row])}`);
  return carried ? undefined : ONE_TILE;
}

function occupiedTiles(grid: Grid, view: OccupancyView): Set<number> {
  const tiles = new Set<number>();
  const { x, y } = view.snapshot.entities;
  const flying = flierSpots(view);
  view.snapshot.entities.id.forEach((_, row) => {
    const size = groundSize(view, row, flying);
    if (size) claim(grid, tiles, { x: Math.floor(x[row]), y: Math.floor(y[row]), ...size });
  });
  return tiles;
}

export function slabAreaOf(level: LevelTerrain): PlacementArea {
  const grid = slabGrid(level);
  return {
    width: level.width,
    height: level.height,
    judge(x, y) {
      if (!grid.inBounds(x, y)) return { bad: [], reason: "outOfBounds" };
      const verdict = canBuildSlab(grid, x, y);
      return verdict.ok
        ? { bad: [], reason: undefined }
        : { bad: [grid.idx(x, y)], reason: verdict.reason };
    },
  };
}

function boardStructures(view: OccupancyView): PlacementBoard["structures"] {
  const { def, kind, owner, x, y } = view.snapshot.entities;
  return Array.from(def, (_, row) => row).flatMap((row) => {
    const structure =
      kind[row] === EntityKind.structure ? view.defs.structureAt(def[row]) : undefined;
    if (!structure) return [];
    const origin = { x: Math.floor(x[row]), y: Math.floor(y[row]) };
    return [
      { defId: structure.id, owner: ownerFromWire(owner[row]), origin, size: structure.footprint },
    ];
  });
}

function placementBoardOf(level: LevelTerrain, view: OccupancyView): PlacementBoard {
  const grid = slabGrid(level);
  return {
    grid,
    structures: boardStructures(view),
    occupied: occupiedTiles(grid, view),
    isRefinery: (defId) => view.defs.structure(defId)?.def.function === "refinery",
  };
}

export function placementAreaOf(
  level: LevelTerrain,
  view: OccupancyView,
  owner: number,
  structureId: string,
): PlacementArea {
  const board = placementBoardOf(level, view);
  return {
    width: level.width,
    height: level.height,
    judge(x, y, size) {
      const verdict = judgePlacement(board, { defId: structureId, owner, origin: { x, y }, size });
      return verdict.reason === null
        ? { bad: [], reason: undefined }
        : { bad: verdict.bad, reason: verdict.detail };
    },
  };
}
