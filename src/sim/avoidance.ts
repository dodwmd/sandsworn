import { EntityKind } from "./defs";
import { fromInt, toInt } from "./fixed";
import { isGroundBody, type FlierLookup } from "./fliers";
import { tilesOfEntity, type Footprint } from "./footprints";
import type { Point } from "./pathfinding";
import { isWaiting } from "./harvestState";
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

  private constructor(
    private readonly world: World,
    private readonly footprints: readonly Footprint[],
    private readonly isFlier: FlierLookup,
  ) {
    this.grid = world.grid;
    this.owners = new Int32Array(this.grid.width * this.grid.height).fill(FREE);
  }

  static from(world: World, footprints: readonly Footprint[], isFlier: FlierLookup): Occupancy {
    const occupancy = new Occupancy(world, footprints, isFlier);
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

  ownerAt(x: number, y: number): number {
    return this.owners[this.grid.idx(x, y)];
  }

  isParked(owner: number): boolean {
    const { order } = this.world.store;
    return this.isStanding(owner) && !isMovingOrder(order[owner]) && !this.isWaiter(owner);
  }

  isStanding(owner: number): boolean {
    return this.world.store.stepping[owner] === Stepping.Idle;
  }

  isWaiter(owner: number): boolean {
    const { store } = this.world;
    return (
      store.kind[owner] === EntityKind.unit &&
      this.isStanding(owner) &&
      isWaiting(store.state[owner])
    );
  }

  private claimBody(world: World, id: number): void {
    const { store, paths } = world;
    if (!isGroundBody(store, this.isFlier, id)) return;
    if (store.kind[id] === EntityKind.structure) {
      this.claimFootprint(id);
      return;
    }
    if (store.stepping[id] === Stepping.Idle) {
      this.claim(id, toInt(store.x[id]), toInt(store.y[id]));
      return;
    }
    const origin = stepOrigin(world, id);
    const target = paths.next(id);
    this.claim(id, origin.x, origin.y);
    this.claim(id, target.x, target.y);
  }

  private claimFootprint(id: number): void {
    for (const { x, y } of tilesOfEntity(this.world, this.footprints, id)) this.claim(id, x, y);
  }
}
