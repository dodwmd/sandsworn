import { FREE, Occupancy } from "./avoidance";
import { EntityKind } from "./defs";
import type { GroundView } from "./fliers";
import type { Point } from "./pathfinding";
import { labelRegions, regionsAround } from "./reachLabels";
import { tileOf } from "./entityTile";
import type { World } from "./world";

export type ReachMode = "now" | "structures";

export class ReachView {
  private occupancy: Occupancy | null = null;
  private standingAt: Map<number, number> | null = null;
  private readonly labelsOf = new Map<string, Int32Array>();

  constructor(
    private readonly world: World,
    private readonly ground: GroundView,
    private readonly speeds: Int32Array,
  ) {}

  canReach(id: number, tiles: readonly Point[], mode: ReachMode): boolean {
    return this.reacher(id, mode)(tiles);
  }

  reacher(id: number, mode: ReachMode): (tiles: readonly Point[]) => boolean {
    const { grid } = this.world;
    const own = tileOf(this.world, id);
    const labels = this.labels(mode, id);
    const home = regionsAround(grid, labels, own);
    return (tiles) =>
      tiles.some(({ x, y }) => {
        if (!grid.inBounds(x, y)) return false;
        return (x === own.x && y === own.y) || home.has(labels[grid.idx(x, y)]);
      });
  }

  underStructure(x: number, y: number): boolean {
    return this.isUnderStructure(this.world.grid.idx(x, y));
  }

  isOccupiedByOther(id: number, tile: Point): boolean {
    const holder = this.standing().get(this.world.grid.idx(tile.x, tile.y));
    return holder !== undefined && holder !== id;
  }

  private standing(): Map<number, number> {
    if (this.standingAt) return this.standingAt;
    const { grid, store } = this.world;
    this.standingAt = new Map();
    for (const entity of store.alive()) {
      if (store.carriedBy[entity] >= 0) continue;
      const tile = tileOf(this.world, entity);
      this.standingAt.set(grid.idx(tile.x, tile.y), entity);
    }
    return this.standingAt;
  }

  private ownership(): Occupancy {
    this.occupancy ??= Occupancy.from(this.world, this.ground.footprints, this.ground.isFlier);
    return this.occupancy;
  }

  private labels(mode: ReachMode, mover: number): Int32Array {
    const key = mode === "now" ? `now:${String(this.world.store.owner[mover])}` : mode;
    const known = this.labelsOf.get(key);
    if (known) return known;
    const blocked =
      mode === "now"
        ? (index: number) => this.isBlockedNow(index, mover)
        : (index: number) => this.isUnderStructure(index);
    const labels = labelRegions(this.world.grid, blocked);
    this.labelsOf.set(key, labels);
    return labels;
  }

  private ownerOfIndex(index: number): number {
    const { grid } = this.world;
    return this.ownership().ownerAt(index % grid.width, Math.floor(index / grid.width));
  }

  private isUnderStructure(index: number): boolean {
    const owner = this.ownerOfIndex(index);
    return owner !== FREE && this.world.store.kind[owner] === EntityKind.structure;
  }

  private isBlockedNow(index: number, mover: number): boolean {
    const owner = this.ownerOfIndex(index);
    if (owner === FREE) return false;
    const occupancy = this.ownership();
    return occupancy.isParked(owner) && !occupancy.isShovable(mover, owner, this.speeds);
  }
}
