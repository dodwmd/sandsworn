import type { DockBoard } from "./dockBoard";
import { surroundings } from "./economyDock";
import type { Footprint } from "./footprints";
import type { Point } from "./pathfinding";
import { gridNeighbours } from "./structureGrid";
import type { Grid } from "./terrain";

interface Dock {
  readonly origin: Point;
  readonly size: Footprint;
  readonly kind: "ring" | "exit";
}

type KeepsExitOpen = (defId: string) => boolean;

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

function exitOf(grid: Grid, { origin, size }: Dock): number[] {
  const y = Math.min(grid.height - 1, origin.y + size.h);
  return grid.inBounds(origin.x, y) ? [grid.idx(origin.x, y)] : [];
}

function ringOf(grid: Grid, { origin, size }: Dock): number[] {
  return surroundings(origin, size)
    .filter(({ x, y }) => grid.inBounds(x, y))
    .map(({ x, y }) => grid.idx(x, y));
}

function hasExit(grid: Grid, dock: Dock, isBlocked: IsBlocked): boolean {
  const starts = dock.kind === "exit" ? exitOf(grid, dock) : ringOf(grid, dock);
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

function docksOf(board: DockBoard, keepsExitOpen: KeepsExitOpen, defId: string, at: Dock): Dock[] {
  const kinds: Dock["kind"][] = [];
  if (board.isRefinery(defId)) kinds.push("ring");
  if (keepsExitOpen(defId)) kinds.push("exit");
  return kinds.map((kind) => ({ ...at, kind }));
}

/**
 * Keeps a seat's refineries and producers usable: a new structure may not leave the dock ring of
 * a refinery, or the spawn exit of a producer, without a free way out onto open ground. A ring or
 * exit that is already shut in is left alone.
 */
export class DockRing {
  private readonly blocked: Set<number>;
  private readonly docks: Dock[];
  private readonly grid: Grid;

  constructor(
    private readonly board: DockBoard,
    player: number,
    private readonly keepsExitOpen: KeepsExitOpen = () => false,
  ) {
    this.grid = board.grid;
    this.blocked = new Set(
      board.structures.flatMap(({ origin, size }) => tilesAt(this.grid, origin, size)),
    );
    this.docks = board.structures
      .filter((s) => s.owner === player)
      .flatMap((s) => docksOf(board, keepsExitOpen, s.defId, { ...s, kind: "ring" }))
      .filter((dock) =>
      hasExit(this.grid, dock, (index) => this.blocked.has(index)),
    );
  }

  keepsDocksOpen(defId: string, site: Point, footprint: Footprint): boolean {
    const covered = new Set(tilesAt(this.grid, site, footprint));
    const isBlocked: IsBlocked = (index) => this.blocked.has(index) || covered.has(index);
    const asDock = this.docksAt(defId, site, footprint);
    return [...this.docks, ...asDock].every((dock) => hasExit(this.grid, dock, isBlocked));
  }

  claim(defId: string, site: Point, footprint: Footprint): void {
    for (const index of tilesAt(this.grid, site, footprint)) this.blocked.add(index);
    this.docks.push(...this.docksAt(defId, site, footprint));
  }

  private docksAt(defId: string, origin: Point, size: Footprint): Dock[] {
    return docksOf(this.board, this.keepsExitOpen, defId, { origin, size, kind: "ring" });
  }
}
