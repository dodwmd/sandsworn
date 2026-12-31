import type { Occupancy } from "./avoidance";
import { Stepping } from "./orderState";
import type { Point } from "./pathfinding";
import type { World } from "./world";

/**
 * Two units of one seat trading tiles: the mover steps onto the friend's tile while the friend
 * steps onto the mover's. Occupancy keeps both tiles with the pair until one of them arrives,
 * then hands each tile to the unit that is about to stand on it, so neither is ever free early.
 * An order given to either unit mid-crossing waits for its arrival (the step is a ThenReplan).
 */
export class Crossing {
  constructor(
    private readonly world: World,
    private readonly occupancy: Occupancy,
  ) {}

  begin(mover: number, friend: number, moverTile: Point): void {
    const { paths, store } = this.world;
    paths.assign(friend, [moverTile]);
    paths.link(mover, friend);
    this.occupancy.enter(friend, moverTile.x, moverTile.y);
    store.stepping[friend] = Stepping.Moving;
  }

  /** Hands each tile of a finished pair to the unit about to stand on it. */
  settle(id: number, origin: Point, target: Point): void {
    const { paths } = this.world;
    const partner = paths.partnerOf(id);
    if (partner < 0) return;
    paths.unlink(id);
    this.occupancy.claim(partner, origin.x, origin.y);
    this.occupancy.claim(id, target.x, target.y);
  }
}
