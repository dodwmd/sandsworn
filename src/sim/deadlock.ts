import { FREE, type Occupancy } from "./avoidance";
import { Stepping } from "./orderState";
import type { World } from "./world";

const MAX_RING = 8;

export class DeadlockBreaker {
  constructor(
    private readonly world: World,
    private readonly occupancy: Occupancy,
  ) {}

  breakRing(id: number): boolean {
    const ring = this.ringThrough(id);
    if (ring) this.occupancy.rotate(ring);
    return ring !== null;
  }

  private ringThrough(id: number): number[] | null {
    const ring = [id];
    for (let hops = 0; hops < MAX_RING; hops++) {
      const next = this.blockerOf(ring[ring.length - 1]);
      if (next === id) return ring;
      if (next === FREE || ring.includes(next)) return null;
      ring.push(next);
    }
    return null;
  }

  private blockerOf(id: number): number {
    const { paths, store } = this.world;
    const waiting = store.stepping[id] === Stepping.Idle && paths.has(id) && !paths.exhausted(id);
    if (!waiting) return FREE;
    const tile = paths.next(id);
    return this.occupancy.ownerAt(tile.x, tile.y);
  }
}
