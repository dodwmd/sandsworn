import { footprintAt, type Footprint } from "./footprints";
import { refineryAt, squaredDistance, tileOf } from "./economySearch";
import { touchesFootprint } from "./economyDock";
import type { EconomyTables } from "./economyTables";
import type { Point } from "./pathfinding";
import type { ReachView } from "./reachView";
import type { World } from "./world";

const SEARCH_RADIUS = 8;

export class HoldingSpot {
  constructor(
    private readonly world: World,
    private readonly tables: EconomyTables,
    private readonly footprints: readonly Footprint[],
    private readonly view: ReachView,
  ) {}

  find(id: number): Point | null {
    const from = tileOf(this.world, id);
    const docks = this.dockAreas();
    const candidates = this.tilesAround(from).filter((tile) => this.isOffLane(tile, docks));
    const usable = candidates.filter((tile) => this.view.isOpenFor(id, tile));
    const reachable = usable.filter((tile) => this.view.canReach(id, [tile], "now"));
    const spot = this.nearest(reachable, from);
    return spot && squaredDistance(spot, from) > 0 ? spot : null;
  }

  private tilesAround(from: Point): Point[] {
    const tiles: Point[] = [];
    for (let dy = -SEARCH_RADIUS; dy <= SEARCH_RADIUS; dy++) {
      for (let dx = -SEARCH_RADIUS; dx <= SEARCH_RADIUS; dx++) {
        tiles.push({ x: from.x + dx, y: from.y + dy });
      }
    }
    return tiles;
  }

  private dockAreas(): { origin: Point; size: Footprint }[] {
    const { store } = this.world;
    const areas: { origin: Point; size: Footprint }[] = [];
    for (const id of store.alive()) {
      if (refineryAt(this.world, this.tables, id)) {
        areas.push({
          origin: tileOf(this.world, id),
          size: footprintAt(this.footprints, store.def[id]),
        });
      }
    }
    return areas;
  }

  private isOffLane(tile: Point, docks: readonly { origin: Point; size: Footprint }[]): boolean {
    if (docks.some(({ origin, size }) => touchesFootprint(tile, origin, size))) return false;
    return !this.nearGlint(tile);
  }

  private nearGlint({ x, y }: Point): boolean {
    const { grid } = this.world;
    for (let dy = -1; dy <= 1; dy++) {
      for (let dx = -1; dx <= 1; dx++) {
        if (grid.inBounds(x + dx, y + dy) && grid.glint(x + dx, y + dy) > 0) return true;
      }
    }
    return false;
  }

  private nearest(tiles: readonly Point[], from: Point): Point | null {
    let best: Point | null = null;
    let bestDistance = Infinity;
    for (const tile of tiles) {
      const distance = squaredDistance(tile, from);
      if (distance < bestDistance) {
        best = tile;
        bestDistance = distance;
      }
    }
    return best;
  }
}
