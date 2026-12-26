import { FREE, type Occupancy } from "./avoidance";
import type { World } from "./world";

const MAX_RING = 8;

export class DeadlockBreaker {
  constructor(
    private readonly world: World,
    private readonly occupancy: Occupancy,
  ) {}

  breakRing(id: number): void {
    const ring = this.ringThrough(id);
    if (ring) this.occupancy.rotate(ring);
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
    return this.occupancy.ownerAt(tile.x, tile.y);
  }
}
