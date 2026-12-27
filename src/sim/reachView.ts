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

  holdsParkedUnit(id: number, tile: Point): boolean {
    const owner = this.ownership().ownerAt(tile.x, tile.y);
    return (
      owner !== FREE &&
      owner !== id &&
      this.world.store.kind[owner] === EntityKind.unit &&
      this.ownership().isParked(owner)
    );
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
