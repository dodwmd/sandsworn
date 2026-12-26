import { Occupancy, stepOrigin } from "./avoidance";
import { ONE, fmul, fromInt, fsqrt, toInt } from "./fixed";
import { findNearestFree } from "./nearestFree";
import { findPath, type Point } from "./pathfinding";
import { Order, isMovingOrder } from "./orders";
import type { World } from "./world";

const SQRT_TWO = fsqrt(fromInt(2));
const SQRT_HALF = fsqrt(ONE >> 1);
const BLOCK_PATIENCE = 3;
const MAX_REPATHS = 4;
const NEAREST_FREE_RADIUS = 8;

class Mover {
  constructor(
    private readonly world: World,
    private readonly occupancy: Occupancy,
    private readonly speeds: Int32Array,
  ) {}

  update(id: number): void {
    const { store } = this.world;
    if (store.stepping[id] === 0 && !isMovingOrder(store.order[id])) return;
    this.run(id, this.speedOf(id));
  }

  private speedOf(id: number): number {
    const def = this.world.store.def[id];
    return def < this.speeds.length ? this.speeds[def] : 0;
  }

  private run(id: number, budget: number): void {
    const { stepping } = this.world.store;
    let remaining = budget;
    while (remaining > 0) {
      if (stepping[id] === 0 && !this.prepare(id)) return;
      remaining = this.travel(id, remaining);
    }
  }

  private prepare(id: number): boolean {
    const { store, paths } = this.world;
    if (!isMovingOrder(store.order[id])) {
      paths.clear(id);
      return false;
    }
    if (this.reachedGoal(id)) return this.finish(id);
    if (!paths.has(id) && !this.plan(id)) return false;
    return this.reachedGoal(id) ? this.finish(id) : this.beginStep(id);
  }

  private reachedGoal(id: number): boolean {
    const { store, paths } = this.world;
    const tile = this.tileOf(id);
    const atDestination = tile.x === store.destX[id] && tile.y === store.destY[id];
    return atDestination || (paths.has(id) && paths.exhausted(id));
  }

  private tileOf(id: number): Point {
    const { x, y } = this.world.store;
    return { x: toInt(x[id]), y: toInt(y[id]) };
  }

  private finish(id: number): false {
    const { store, paths } = this.world;
    store.order[id] = Order.Idle;
    store.repaths[id] = 0;
    store.blockedTicks[id] = 0;
    paths.clear(id);
    return false;
  }

  private plan(id: number): boolean {
    const { grid, paths } = this.world;
    const blocked = this.occupancy.blockedFor(id, this.world.store.repaths[id] > 0);
    const result = findPath(grid, this.tileOf(id), this.goalOf(id), { blocked });
    if (!result.reachable) return this.finish(id);
    paths.assign(id, result.steps);
    return true;
  }

  private goalOf(id: number): Point {
    const { store, grid } = this.world;
    const destination = { x: store.destX[id], y: store.destY[id] };
    if (this.occupancy.isFreeFor(id, destination.x, destination.y)) return destination;
    const blocked = this.occupancy.blockedFor(id, store.repaths[id] > 0);
    return findNearestFree(grid, destination, blocked, NEAREST_FREE_RADIUS) ?? destination;
  }

  private beginStep(id: number): boolean {
    const { store, paths } = this.world;
    const next = paths.next(id);
    if (!this.occupancy.isFreeFor(id, next.x, next.y)) return this.onBlocked(id);
    this.occupancy.claim(id, next.x, next.y);
    store.stepping[id] = 1;
    store.blockedTicks[id] = 0;
    return true;
  }

  private onBlocked(id: number): boolean {
    const { store, paths } = this.world;
    store.blockedTicks[id]++;
    if (store.blockedTicks[id] < BLOCK_PATIENCE) return false;
    store.blockedTicks[id] = 0;
    if (store.repaths[id] >= MAX_REPATHS) return this.finish(id);
    store.repaths[id]++;
    paths.clear(id);
    return false;
  }

  private travel(id: number, budget: number): number {
    const { store } = this.world;
    const target = this.world.paths.next(id);
    const dx = fromInt(target.x) - store.x[id];
    const dy = fromInt(target.y) - store.y[id];
    const diagonal = dx !== 0 && dy !== 0;
    const distance = diagonal ? fmul(Math.abs(dx), SQRT_TWO) : Math.abs(dx) + Math.abs(dy);
    if (distance <= budget) {
      this.arrive(id, target);
      return budget - distance;
    }
    const along = diagonal ? fmul(budget, SQRT_HALF) : budget;
    store.x[id] += Math.sign(dx) * along;
    store.y[id] += Math.sign(dy) * along;
    return 0;
  }

  private arrive(id: number, target: Point): void {
    const { store, paths } = this.world;
    const origin = stepOrigin(this.world, id);
    store.x[id] = fromInt(target.x);
    store.y[id] = fromInt(target.y);
    this.occupancy.release(id, origin.x, origin.y);
    paths.advance(id);
    if (store.stepping[id] === 2) paths.clear(id);
    store.stepping[id] = 0;
    if (isMovingOrder(store.order[id]) && this.reachedGoal(id)) this.finish(id);
  }
}

export function createMovementSystem(speeds: Int32Array): (world: World) => void {
  return (world) => {
    const mover = new Mover(world, Occupancy.from(world), speeds);
    for (const id of world.store.alive()) mover.update(id);
  };
}
