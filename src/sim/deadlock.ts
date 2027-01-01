import { FREE, type Occupancy } from "./avoidance";
import { toInt } from "./fixed";
import { Stepping } from "./orderState";
import type { World } from "./world";

const MAX_RING = 8;

export class DeadlockBreaker {
  constructor(
    private readonly world: World,
    private readonly occupancy: Occupancy,
  ) {}

  breakRing(id: number): void {
    const ring = this.ringThrough(id);
    if (ring) this.rotate(ring);
  }

  private rotate(ring: readonly number[]): void {
    const { store, paths } = this.world;
    const tiles = ring.map((id) => ({ x: store.x[id], y: store.y[id] }));
    ring.forEach((id, index) => {
      this.occupancy.leave(id, toInt(tiles[index].x), toInt(tiles[index].y));
    });
    ring.forEach((id, index) => {
      const next = tiles[(index + 1) % ring.length];
      store.x[id] = next.x;
      store.y[id] = next.y;
      this.occupancy.enter(id, toInt(next.x), toInt(next.y));
      paths.advance(id);
    });
  }

  private ringThrough(id: number): number[] | null {
    const ring = [id];
    for (let hops = 0; hops < MAX_RING; hops++) {
      const next = this.blockerOf(ring[ring.length - 1]);
      if (next === id) return ring;
      if (next === FREE) return null;
      ring.push(next);
    }
    return null;
  }

  private blockerOf(id: number): number {
    const { paths } = this.world;
    if (paths.exhausted(id)) return FREE;
    const tile = paths.next(id);
    const owner = this.occupancy.ownerAt(tile.x, tile.y);
    return owner !== FREE && this.world.store.stepping[owner] !== Stepping.Idle ? FREE : owner;
  }
}
