import type { DockBoard } from "./dockBoard";
import { surroundings } from "./economyDock";
import type { Footprint } from "./footprints";
import type { Point } from "./pathfinding";
import { gridNeighbours } from "./structureGrid";
import type { Grid } from "./terrain";

/** Tiles a seat must keep a free way out of onto open ground. */
type Starts = readonly number[];

export interface KeptOpen {
  readonly keepsExitOpen: (defId: string) => boolean;
  readonly unitTiles: readonly Point[];
}

const KEEPS_NOTHING_OPEN: KeptOpen = { keepsExitOpen: () => false, unitTiles: [] };

type IsBlocked = (index: number) => boolean;

export function tilesAt(grid: Grid, origin: Point, size: Footprint): number[] {
  const tiles: number[] = [];
  for (let dy = 0; dy < size.h; dy++) {
    for (let dx = 0; dx < size.w; dx++) {
      if (grid.inBounds(origin.x + dx, origin.y + dy)) {
        tiles.push(grid.idx(origin.x + dx, origin.y + dy));
      }
    }
  }
  return tiles;
}

function exitStarts(grid: Grid, origin: Point, size: Footprint): Starts {
  const y = Math.min(grid.height - 1, origin.y + size.h);
  const row = Array.from({ length: size.w }, (_, dx) => origin.x + dx);
  return row.filter((x) => grid.inBounds(x, y)).map((x) => grid.idx(x, y));
}

function ringStarts(grid: Grid, origin: Point, size: Footprint): Starts {
  return surroundings(origin, size)
    .filter(({ x, y }) => grid.inBounds(x, y))
    .map(({ x, y }) => grid.idx(x, y));
}

function hasExit(grid: Grid, starts: Starts, isBlocked: IsBlocked): boolean {
  const queue = starts.filter((index) => !isBlocked(index));
  const seen = new Set(queue);
  for (const index of queue) {
    if (grid.slabs[index] === 0) return true;
    for (const next of gridNeighbours(grid, index)) {
      if (seen.has(next) || isBlocked(next)) continue;
      seen.add(next);
      queue.push(next);
    }
  }
  return false;
}

/**
 * Keeps a seat's refineries, producers and units usable: a new structure may not leave the dock
 * ring of a refinery, the spawn exit of a producer or a unit's tile without a free way out onto
 * open ground. Starts that are already shut in are left alone.
 */
export class DockRing {
  private readonly blocked: Set<number>;
  private readonly docks: Starts[];
  private readonly units: number[];
  private readonly grid: Grid;

  constructor(
    private readonly board: DockBoard,
    player: number,
    private readonly kept: KeptOpen = KEEPS_NOTHING_OPEN,
  ) {
    this.grid = board.grid;
    this.blocked = new Set(
      board.structures.flatMap(({ origin, size }) => tilesAt(this.grid, origin, size)),
    );
    const built = board.structures
      .filter((s) => s.owner === player)
      .flatMap((s) => this.startsOf(s.defId, s.origin, s.size));
    this.units = kept.unitTiles.map((tile) => this.grid.idx(tile.x, tile.y));
    const isBlocked: IsBlocked = (index) => this.blocked.has(index);
    this.docks = built.filter((starts) => hasExit(this.grid, starts, isBlocked));
    this.units = this.units.filter((tile) => hasExit(this.grid, [tile], isBlocked));
  }

  keepsDocksOpen(defId: string, site: Point, footprint: Footprint): boolean {
    const covered = new Set(tilesAt(this.grid, site, footprint));
    const isBlocked: IsBlocked = (index) => this.blocked.has(index) || covered.has(index);
    const asDock = this.startsOf(defId, site, footprint);
    const unitsLeftOpen = this.units.every(
      (tile) => covered.has(tile) || hasExit(this.grid, [tile], isBlocked),
    );
    return (
      unitsLeftOpen &&
      [...this.docks, ...asDock].every((starts) => hasExit(this.grid, starts, isBlocked))
    );
  }

  claim(defId: string, site: Point, footprint: Footprint): void {
    for (const index of tilesAt(this.grid, site, footprint)) this.blocked.add(index);
    this.docks.push(...this.startsOf(defId, site, footprint));
  }

  private startsOf(defId: string, origin: Point, size: Footprint): Starts[] {
    const starts: Starts[] = [];
    if (this.board.isRefinery(defId)) starts.push(ringStarts(this.grid, origin, size));
    if (this.kept.keepsExitOpen(defId)) starts.push(exitStarts(this.grid, origin, size));
    return starts;
  }
}
