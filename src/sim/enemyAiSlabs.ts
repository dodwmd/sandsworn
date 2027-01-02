import type { Point } from "../ai/types";
import type { Clearance } from "./enemyAiClearance";
import type { AiView } from "./enemyAiView";
import type { Footprint } from "./footprints";
import { occupiedTiles } from "./occupancy";
import { gridNeighbours } from "./structureGrid";

const REACH = 12;

interface Block {
  readonly origin: Point;
  readonly missing: readonly number[];
}

function squaredDistance(a: Point, b: Point): number {
  return (a.x - b.x) ** 2 + (a.y - b.y) ** 2;
}

function isBetter(
  block: Block,
  distance: number,
  best: Block | undefined,
  bestDistance: number,
): boolean {
  if (best === undefined || block.missing.length < best.missing.length) return true;
  return block.missing.length === best.missing.length && distance < bestDistance;
}

/** Where a seat may lay slab so a structure of a given size fits beside its own base. */
export class SlabGround {
  private readonly occupied: Set<number>;
  private readonly ringKept = new Map<number, boolean>();

  constructor(
    private readonly view: AiView,
    private readonly player: number,
    private readonly clearance: Clearance,
  ) {
    this.occupied = occupiedTiles(view.world, view.defs);
  }

  sitesFor(defIds: readonly string[], near: Point): Partial<Record<string, Point>> {
    const sites: Partial<Record<string, Point>> = {};
    for (const defId of defIds) {
      const footprint = this.view.defs.structure(defId)?.def.footprint;
      const tile = footprint && this.nextTile(defId, footprint, near);
      if (tile) sites[defId] = tile;
    }
    return sites;
  }

  private nextTile(defId: string, footprint: Footprint, near: Point): Point | undefined {
    const block = this.cheapestBlock(defId, footprint, near);
    const index = block?.missing.find((tile) => this.joinsSeenSlab(tile));
    return index === undefined ? undefined : this.pointOf(index);
  }

  private cheapestBlock(defId: string, footprint: Footprint, near: Point): Block | undefined {
    const { open, accepts } = this.clearance.spaceFor(defId, footprint);
    const { grid } = this.view.world;
    let best: Block | undefined;
    let bestDistance = Infinity;
    for (let y = Math.max(0, near.y - REACH); y <= Math.min(grid.height - 1, near.y + REACH); y++) {
      for (
        let x = Math.max(0, near.x - REACH);
        x <= Math.min(grid.width - 1, near.x + REACH);
        x++
      ) {
        const block = this.blockAt({ x, y }, footprint, open);
        if (block === undefined || !accepts(block.origin)) continue;
        const distance = squaredDistance(block.origin, near);
        if (isBetter(block, distance, best, bestDistance)) [best, bestDistance] = [block, distance];
      }
    }
    return best;
  }

  private blockAt(origin: Point, size: Footprint, open: ReadonlySet<number>): Block | undefined {
    const { grid } = this.view.world;
    const missing: number[] = [];
    for (let dy = 0; dy < size.h; dy++) {
      for (let dx = 0; dx < size.w; dx++) {
        if (!grid.inBounds(origin.x + dx, origin.y + dy)) return undefined;
        const index = grid.idx(origin.x + dx, origin.y + dy);
        if (open.has(index)) continue;
        if (!this.canLay(index)) return undefined;
        missing.push(index);
      }
    }
    return missing.some((index) => this.joinsSeenSlab(index)) ? { origin, missing } : undefined;
  }

  private canLay(index: number): boolean {
    const { grid } = this.view.world;
    const tile = this.pointOf(index);
    const bareRock = grid.terrain(tile.x, tile.y) === "rock" && !grid.slab(tile.x, tile.y);
    return bareRock && !this.occupied.has(index) && this.isSeen(tile) && this.keepsRingsOpen(index);
  }

  private keepsRingsOpen(index: number): boolean {
    const known = this.ringKept.get(index);
    if (known !== undefined) return known;
    const kept = this.clearance.keepsDocksOpenAfterSlab(this.pointOf(index));
    this.ringKept.set(index, kept);
    return kept;
  }

  private joinsSeenSlab(index: number): boolean {
    const { grid } = this.view.world;
    return gridNeighbours(grid, index).some(
      (next) => this.clearance.joined.has(next) && this.isSeen(this.pointOf(next)),
    );
  }

  private isSeen({ x, y }: Point): boolean {
    return this.view.fog?.isVisible(this.player, x, y) ?? true;
  }

  private pointOf(index: number): Point {
    const { grid } = this.view.world;
    return { x: index % grid.width, y: Math.floor(index / grid.width) };
  }
}
