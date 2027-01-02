import type { DockBoard } from "./dockBoard";
import { surroundings } from "./economyDock";
import type { Footprint } from "./footprints";
import type { Point } from "./pathfinding";
import { gridNeighbours } from "./structureGrid";
import type { Grid } from "./terrain";

interface Dock {
  readonly origin: Point;
  readonly size: Footprint;
}

type IsBlocked = (index: number) => boolean;
type IsSlab = (index: number) => boolean;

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

function ringOf(grid: Grid, { origin, size }: Dock): number[] {
  return surroundings(origin, size)
    .filter(({ x, y }) => grid.inBounds(x, y))
    .map(({ x, y }) => grid.idx(x, y));
}

function hasExit(grid: Grid, dock: Dock, isBlocked: IsBlocked, isSlab: IsSlab): boolean {
  const queue = ringOf(grid, dock).filter((index) => !isBlocked(index));
  const seen = new Set(queue);
  for (const index of queue) {
    if (!isSlab(index)) return true;
    for (const next of gridNeighbours(grid, index)) {
      if (seen.has(next) || isBlocked(next)) continue;
      seen.add(next);
      queue.push(next);
    }
  }
  return false;
}

function builtDocks(board: DockBoard, player: number): Dock[] {
  return board.structures
    .filter((s) => s.owner === player && board.isRefinery(s.defId))
    .map(({ origin, size }) => ({ origin, size }));
}

/**
 * Keeps a seat's refineries usable: a new structure may not leave the dock ring of a refinery
 * without a free way out onto open ground. A ring that is already shut in is left alone.
 */
export class DockRing {
  private readonly blocked: Set<number>;
  private readonly docks: Dock[];
  private readonly grid: Grid;

  constructor(
    private readonly board: DockBoard,
    player: number,
  ) {
    this.grid = board.grid;
    this.blocked = new Set(
      board.structures.flatMap(({ origin, size }) => tilesAt(this.grid, origin, size)),
    );
    this.docks = builtDocks(board, player).filter((dock) =>
      hasExit(this.grid, dock, (index) => this.blocked.has(index), this.isSlab),
    );
  }

  private readonly isSlab: IsSlab = (index) => this.grid.slabs[index] !== 0;

  keepsDocksOpenAfterSlab(tile: Point): boolean {
    const laid = this.grid.idx(tile.x, tile.y);
    const isBlocked: IsBlocked = (index) => this.blocked.has(index);
    const isSlab: IsSlab = (index) => index === laid || this.isSlab(index);
    return this.docks.every((dock) => hasExit(this.grid, dock, isBlocked, isSlab));
  }

  keepsDocksOpen(defId: string, site: Point, footprint: Footprint): boolean {
    const covered = new Set(tilesAt(this.grid, site, footprint));
    const isBlocked: IsBlocked = (index) => this.blocked.has(index) || covered.has(index);
    const asDock: Dock[] = this.board.isRefinery(defId) ? [{ origin: site, size: footprint }] : [];
    return [...this.docks, ...asDock].every((dock) =>
      hasExit(this.grid, dock, isBlocked, this.isSlab),
    );
  }

  claim(defId: string, site: Point, footprint: Footprint): void {
    for (const index of tilesAt(this.grid, site, footprint)) this.blocked.add(index);
    if (this.board.isRefinery(defId)) this.docks.push({ origin: site, size: footprint });
  }
}
