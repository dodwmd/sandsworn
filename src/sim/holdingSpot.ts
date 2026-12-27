import { squaredDistance, tileOf } from "./economySearch";
import type { Point } from "./pathfinding";
import type { ReachView } from "./reachView";
import type { World } from "./world";

const SEARCH_RADIUS = 8;

export class HoldingSpot {
  constructor(
    private readonly world: World,
    private readonly view: ReachView,
  ) {}

  find(id: number): Point | null {
    const from = tileOf(this.world, id);
    const open = this.tilesAround(from).filter((tile) => this.view.isOpenFor(id, tile));
    const offLane = open.filter((tile) => !this.nearGlint(tile));
    const reachable = offLane.filter((tile) => this.view.canReach(id, [tile], "now"));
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

  private nearGlint({ x, y }: Point): boolean {
    const { grid } = this.world;
    for (let dy = -1; dy <= 1; dy++) {
      for (let dx = -1; dx <= 1; dx++) {
        if (grid.glint(x + dx, y + dy) > 0) return true;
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
