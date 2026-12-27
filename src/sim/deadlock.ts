import { FREE, type Occupancy } from "./avoidance";
import { toInt } from "./fixed";
import type { Point } from "./pathfinding";
import type { World } from "./world";

const MAX_RING = 32;

export class DeadlockBreaker {
  private readonly rotated = new Set<number>();

  constructor(
    private readonly world: World,
    private readonly occupancy: Occupancy,
  ) {}

  breakRing(id: number): void {
    const ring = this.ringThrough(id);
    if (ring && !ring.some((member) => this.rotated.has(member))) this.rotate(ring);
  }

  hasMoved(id: number): boolean {
    return this.rotated.has(id);
  }

  exchange(id: number, other: number): void {
    if (this.rotated.has(id) || this.rotated.has(other)) return;
    const { store, paths } = this.world;
    const mine = { x: store.x[id], y: store.y[id] };
    store.x[id] = store.x[other];
    store.y[id] = store.y[other];
    store.x[other] = mine.x;
    store.y[other] = mine.y;
    paths.advance(id);
    this.keepRoute(other, { x: toInt(store.x[id]), y: toInt(store.y[id]) });
    store.blockedTicks[id] = 0;
    this.rotated.add(id).add(other);
  }

  private keepRoute(id: number, from: Point): void {
    const { paths, store } = this.world;
    if (!paths.has(id) || paths.exhausted(id)) return;
    const next = paths.next(id);
    const here = { x: toInt(store.x[id]), y: toInt(store.y[id]) };
    if (next.x === here.x && next.y === here.y) paths.advance(id);
    else paths.prepend(id, from);
  }

  private rotate(ring: readonly number[]): void {
    const { store, paths } = this.world;
    const tiles = ring.map((id) => ({ x: store.x[id], y: store.y[id] }));
    ring.forEach((id, index) => {
      this.rotated.add(id);
      const next = tiles[(index + 1) % ring.length];
      store.x[id] = next.x;
      store.y[id] = next.y;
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
    return this.occupancy.ownerAt(tile.x, tile.y);
  }
}
