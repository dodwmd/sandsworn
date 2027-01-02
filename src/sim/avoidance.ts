import { speedOfDef } from "./speedLookup";
import { EntityKind } from "./defs";
import { fromInt, toInt } from "./fixed";
import { isGroundBody, type FlierLookup } from "./fliers";
import { tilesOfEntity, type Footprint } from "./footprints";
import type { Point } from "./pathfinding";
import { HoldList } from "./holdList";
import { HarvestState } from "./harvestState";
import { Order, Stepping, isMovingOrder } from "./orderState";
import type { World } from "./world";

export const FREE = -1;
export const NO_FRIEND = -1;

export function stepOrigin(world: World, id: number): Point {
  const to = world.paths.next(id);
  const { x, y } = world.store;
  return {
    x: to.x - Math.sign(fromInt(to.x) - x[id]),
    y: to.y - Math.sign(fromInt(to.y) - y[id]),
  };
}

export class Occupancy {
  private readonly holds: HoldList;
  private readonly grid: World["grid"];

  private constructor(
    private readonly world: World,
    private readonly footprints: readonly Footprint[],
    private readonly isFlier: FlierLookup,
  ) {
    this.grid = world.grid;
    this.holds = new HoldList(this.grid.width * this.grid.height);
  }

  static from(world: World, footprints: readonly Footprint[], isFlier: FlierLookup): Occupancy {
    const occupancy = new Occupancy(world, footprints, isFlier);
    occupancy.claimAll();
    return occupancy;
  }

  /** Every body (structure tile, standing unit, step origin, step target) holds a tile through here. */
  enter(id: number, x: number, y: number): void {
    if (!this.grid.inBounds(x, y)) return;
    const index = this.grid.idx(x, y);
    this.holds.add(index, id);
  }

  /**
   * The only way a step begins. Two units of one seat trading tiles (`friend`) each step onto the
   * other's tile at their own speed, and both steps are held here, so neither tile is free until
   * both units have arrived. An order given to the friend mid-crossing waits for its arrival (the
   * step is a ThenReplan), so the crossing finishes first.
   */
  beginStep(id: number, from: Point, next: Point, friend = NO_FRIEND): void {
    this.enter(id, next.x, next.y);
    this.world.store.stepping[id] = Stepping.Moving;
    if (friend === NO_FRIEND) return;
    this.enter(friend, from.x, from.y);
    this.world.paths.assign(friend, [from]);
    this.world.store.stepping[friend] = Stepping.Moving;
  }

  /** A body gives up one hold; the tile is named after a body that still holds it, or is free. */
  leave(id: number, x: number, y: number): void {
    if (!this.grid.inBounds(x, y)) return;
    this.holds.remove(this.grid.idx(x, y), id);
  }

  holdCount(x: number, y: number): number {
    return this.holds.count(this.grid.idx(x, y));
  }

  isFreeFor(id: number, x: number, y: number): boolean {
    const owner = this.ownerAt(x, y);
    return owner === FREE || owner === id;
  }

  parkedBlockers(id: number): (x: number, y: number) => boolean {
    return (x, y) => !this.isFreeFor(id, x, y) && this.isParked(this.ownerAt(x, y));
  }

  solidBlockers(
    id: number,
    isShovable: (other: number) => boolean,
  ): (x: number, y: number) => boolean {
    const parked = this.parkedBlockers(id);
    return (x, y) => parked(x, y) && !isShovable(this.ownerAt(x, y));
  }

  isIdleFriend(mover: number, other: number): boolean {
    const { store } = this.world;
    return (
      store.kind[other] === EntityKind.unit &&
      store.owner[other] === store.owner[mover] &&
      store.order[other] === Order.Idle &&
      store.state[other] === HarvestState.Idle &&
      this.isParked(other)
    );
  }

  isShovable(mover: number, other: number, speeds: Int32Array): boolean {
    return this.isIdleFriend(mover, other) && speedOfDef(speeds, this.world.store.def[other]) > 0;
  }

  ownerAt(x: number, y: number): number {
    return this.holds.last(this.grid.idx(x, y), FREE);
  }

  isParked(owner: number): boolean {
    const { stepping, order } = this.world.store;
    return stepping[owner] === Stepping.Idle && !isMovingOrder(order[owner]);
  }

  private claimAll(): void {
    const { store, paths } = this.world;
    const walking = (id: number): boolean =>
      isGroundBody(store, this.isFlier, id) && this.isWalking(id);
    for (const id of store.alive()) if (walking(id)) this.enterTile(id, stepOrigin(this.world, id));
    for (const id of store.alive()) if (walking(id)) this.enterTile(id, paths.next(id));
    for (const id of store.alive()) {
      if (isGroundBody(store, this.isFlier, id) && !this.isWalking(id)) this.claimStanding(id);
    }
  }

  private isWalking(id: number): boolean {
    const { store } = this.world;
    return store.stepping[id] !== Stepping.Idle;
  }

  private enterTile(id: number, tile: { x: number; y: number }): void {
    this.enter(id, tile.x, tile.y);
  }

  private claimStanding(id: number): void {
    const { store } = this.world;
    if (store.kind[id] === EntityKind.structure) this.claimFootprint(id);
    else this.enter(id, toInt(store.x[id]), toInt(store.y[id]));
  }

  private claimFootprint(id: number): void {
    for (const { x, y } of tilesOfEntity(this.world, this.footprints, id)) this.enter(id, x, y);
  }
}
