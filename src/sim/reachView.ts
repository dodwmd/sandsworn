import { FREE, Occupancy } from "./avoidance";
import { EntityKind } from "./defs";
import type { Footprint } from "./footprints";
import type { Point } from "./pathfinding";
import { labelRegions, regionsAround } from "./reachLabels";
import { tileOf } from "./economySearch";
import type { World } from "./world";

export type ReachMode = "now" | "structures";

export class ReachView {
  private occupancy: Occupancy | null = null;
  private standingAt: Map<number, number> | null = null;
  private readonly labelsOf = new Map<ReachMode, Int32Array>();

  constructor(
    private readonly world: World,
    private readonly footprints: readonly Footprint[],
  ) {}

  canReach(id: number, tiles: readonly Point[], mode: ReachMode): boolean {
    return this.reacher(id, mode)(tiles);
  }

  reacher(id: number, mode: ReachMode): (tiles: readonly Point[]) => boolean {
    const { grid } = this.world;
    const own = tileOf(this.world, id);
    const labels = this.labels(mode);
    const home = regionsAround(grid, labels, own);
    return (tiles) =>
      tiles.some(({ x, y }) => {
        if (!grid.inBounds(x, y)) return false;
        return (x === own.x && y === own.y) || home.has(labels[grid.idx(x, y)]);
      });
  }

  holdsOtherUnit(id: number, tile: Point): boolean {
    const holder = this.standing().get(this.world.grid.idx(tile.x, tile.y));
    return holder !== undefined && holder !== id;
  }

  private standing(): Map<number, number> {
    if (this.standingAt) return this.standingAt;
    const { grid, store } = this.world;
    this.standingAt = new Map();
    for (const unit of store.alive()) {
      if (store.kind[unit] !== EntityKind.unit) continue;
      const tile = tileOf(this.world, unit);
      if (grid.inBounds(tile.x, tile.y)) this.standingAt.set(grid.idx(tile.x, tile.y), unit);
    }
    return this.standingAt;
  }

  isOpenFor(id: number, tile: Point): boolean {
    const { grid } = this.world;
    const labels = this.labels("structures");
    if (!grid.inBounds(tile.x, tile.y)) return false;
    const owner = this.ownership().ownerAt(tile.x, tile.y);
    if (owner !== FREE && owner !== id) return false;
    for (let dy = -1; dy <= 1; dy++) {
      for (let dx = -1; dx <= 1; dx++) {
        const open = grid.inBounds(tile.x + dx, tile.y + dy);
        if (!open || labels[grid.idx(tile.x + dx, tile.y + dy)] < 0) return false;
      }
    }
    return true;
  }

  private ownership(): Occupancy {
    this.occupancy ??= Occupancy.from(this.world, this.footprints);
    return this.occupancy;
  }

  private labels(mode: ReachMode): Int32Array {
    const known = this.labelsOf.get(mode);
    if (known) return known;
    const labels = labelRegions(this.world.grid, (index) => this.isBlocked(index, mode));
    this.labelsOf.set(mode, labels);
    return labels;
  }

  private isBlocked(index: number, mode: ReachMode): boolean {
    const { grid, store } = this.world;
    const occupancy = this.ownership();
    const owner = occupancy.ownerAt(index % grid.width, Math.floor(index / grid.width));
    if (owner === FREE) return false;
    if (mode === "structures") return store.kind[owner] === EntityKind.structure;
    return occupancy.isParked(owner);
  }
}
