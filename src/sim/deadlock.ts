import { FREE, type Occupancy } from "./avoidance";
import { toInt } from "./fixed";
import { Stepping } from "./orderState";
import type { World } from "./world";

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
    const members = new Set(ring);
    let next = this.blockerOf(id);
    while (next !== id && next !== FREE && !members.has(next)) {
      ring.push(next);
      members.add(next);
      next = this.blockerOf(next);
    }
    return next === id ? ring : null;
  }

  private blockerOf(id: number): number {
    const { paths } = this.world;
    if (paths.exhausted(id)) return FREE;
    const tile = paths.next(id);
    const owner = this.occupancy.ownerAt(tile.x, tile.y);
    return owner !== FREE && this.world.store.stepping[owner] !== Stepping.Idle ? FREE : owner;
  }
}
