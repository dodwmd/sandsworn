import { fromInt, toInt } from "./fixed";
import type { Point } from "./pathfinding";
import { Stepping, isMovingOrder } from "./orderState";
import type { World } from "./world";

export const FREE = -1;

export function stepOrigin(world: World, id: number): Point {
  const to = world.paths.next(id);
  const { x, y } = world.store;
  return {
    x: to.x - Math.sign(fromInt(to.x) - x[id]),
    y: to.y - Math.sign(fromInt(to.y) - y[id]),
  };
}

export class Occupancy {
  private readonly owners: Int32Array;
  private readonly grid: World["grid"];

  private constructor(private readonly world: World) {
    this.grid = world.grid;
    this.owners = new Int32Array(this.grid.width * this.grid.height).fill(FREE);
  }

  static from(world: World): Occupancy {
    const occupancy = new Occupancy(world);
    for (const id of world.store.alive()) occupancy.claimBody(world, id);
    return occupancy;
  }

  claim(id: number, x: number, y: number): void {
    if (this.grid.inBounds(x, y)) this.owners[this.grid.idx(x, y)] = id;
  }

  release(id: number, x: number, y: number): void {
    if (this.grid.inBounds(x, y) && this.owners[this.grid.idx(x, y)] === id) {
      this.owners[this.grid.idx(x, y)] = FREE;
    }
  }

  isFreeFor(id: number, x: number, y: number): boolean {
    const owner = this.owners[this.grid.idx(x, y)];
    return owner === FREE || owner === id;
  }

  parkedBlockers(id: number): (x: number, y: number) => boolean {
    return (x, y) => !this.isFreeFor(id, x, y) && this.isParked(this.owners[this.grid.idx(x, y)]);
  }

  rotate(ring: readonly number[]): void {
    const { store, paths } = this.world;
    const tiles = ring.map((id) => ({ x: toInt(store.x[id]), y: toInt(store.y[id]) }));
    ring.forEach((id, index) => {
      this.place(id, tiles[(index + 1) % ring.length]);
      paths.advance(id);
      store.blockedTicks[id] = 0;
    });
  }

  private place(id: number, tile: Point): void {
    this.world.store.x[id] = fromInt(tile.x);
    this.world.store.y[id] = fromInt(tile.y);
    this.claim(id, tile.x, tile.y);
  }

  ownerAt(x: number, y: number): number {
    return this.owners[this.grid.idx(x, y)];
  }

  isParked(owner: number): boolean {
    const { stepping, order } = this.world.store;
    return stepping[owner] === Stepping.Idle && !isMovingOrder(order[owner]);
  }

  private claimBody(world: World, id: number): void {
    const { store, paths } = world;
    if (store.stepping[id] === Stepping.Idle) {
      this.claim(id, toInt(store.x[id]), toInt(store.y[id]));
      return;
    }
    const origin = stepOrigin(world, id);
    const target = paths.next(id);
    this.claim(id, origin.x, origin.y);
    this.claim(id, target.x, target.y);
  }
}
