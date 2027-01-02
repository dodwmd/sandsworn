import { FREE, Occupancy } from "./avoidance";
import { EntityKind } from "./defs";
import type { GroundView } from "./fliers";
import type { Point } from "./pathfinding";
import { labelRegions, regionsAround } from "./reachLabels";
import { tileOf } from "./entityTile";
import type { World } from "./world";

const NO_ASKER = -1;

export type ReachMode = "now" | "movable" | "structures";

export class ReachView {
  private occupancy: Occupancy | null = null;
  private standingAt: Map<number, number> | null = null;
  private readonly labelsOf = new Map<string, Int32Array>();

  constructor(
    private readonly world: World,
    private readonly ground: GroundView,
  ) {}

  canReach(id: number, tiles: readonly Point[], mode: ReachMode): boolean {
    return this.reacher(id, mode)(tiles);
  }

  reacher(id: number, mode: ReachMode): (tiles: readonly Point[]) => boolean {
    const { grid } = this.world;
    const own = tileOf(this.world, id);
    const labels = this.labels(id, mode);
    const home = regionsAround(grid, labels, own);
    return (tiles) =>
      tiles.some(({ x, y }) => {
        if (!grid.inBounds(x, y)) return false;
        return (x === own.x && y === own.y) || home.has(labels[grid.idx(x, y)]);
      });
  }

  underStructure(x: number, y: number): boolean {
    return this.isBlocked(this.world.grid.idx(x, y), "structures", NO_ASKER);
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

  private labels(asker: number, mode: ReachMode): Int32Array {
    const key = mode === "movable" ? `${mode}:${String(this.world.store.owner[asker])}` : mode;
    const known = this.labelsOf.get(key);
    if (known) return known;
    const labels = labelRegions(this.world.grid, (index) => this.isBlocked(index, mode, asker));
    this.labelsOf.set(key, labels);
    return labels;
  }

  private isBlocked(index: number, mode: ReachMode, asker: number): boolean {
    const { grid, store } = this.world;
    const occupancy = this.ownership();
    const owner = occupancy.ownerAt(index % grid.width, Math.floor(index / grid.width));
    if (owner === FREE) return false;
    if (mode === "structures") return store.kind[owner] === EntityKind.structure;
    if (!occupancy.isParked(owner)) return false;
    return mode === "now" || !occupancy.isIdleFriend(asker, owner);
  }
}
