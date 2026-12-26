import { Occupancy, stepOrigin } from "./avoidance";
import { DeadlockBreaker } from "./deadlock";
import { EntityKind } from "./entityKind";
import { ONE, fmul, fromInt, fsqrt, toInt } from "./fixed";
import { NEAREST_FREE_RADIUS } from "./goals";
import { findNearestFree } from "./nearestFree";
import { findPath, type PathResult, type Point } from "./pathfinding";
import { Order, Stepping, isMovingOrder } from "./orderState";
import type { World } from "./world";

const SQRT_TWO = fsqrt(fromInt(2));
const SQRT_HALF = fsqrt(ONE >> 1);
const BLOCK_PATIENCE = 3;
const MAX_REPATHS = 4;
const GIVE_UP_TICKS = 1200;
export const PLANS_PER_TICK = 16;

class Mover {
  private plansLeft = PLANS_PER_TICK;
  private readonly breaker: DeadlockBreaker;

  constructor(
    private readonly world: World,
    private readonly occupancy: Occupancy,
    private readonly speeds: Int32Array,
  ) {
    this.breaker = new DeadlockBreaker(world, occupancy);
  }

  update(id: number): void {
    if (this.world.store.kind[id] === EntityKind.unit) this.run(id, this.speedOf(id));
  }

  private speedOf(id: number): number {
    const def = this.world.store.def[id];
    return def < this.speeds.length ? this.speeds[def] : 0;
  }

  private run(id: number, budget: number): void {
    const { stepping } = this.world.store;
    let remaining = budget;
    while (remaining > 0) {
      if (stepping[id] === Stepping.Idle && !this.prepare(id)) return;
      remaining = this.travel(id, remaining);
    }
  }

  private prepare(id: number): boolean {
    const { store, paths } = this.world;
    if (!isMovingOrder(store.order[id])) return false;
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
    this.world.store.order[id] = Order.Idle;
    this.world.paths.clear(id);
    return false;
  }

  private plan(id: number): boolean {
    if (this.plansLeft === 0) return false;
    this.plansLeft--;
    const goal = this.goalOf(id);
    const route = goal ? this.route(id, goal) : null;
    if (!route?.reachable) return this.finish(id);
    this.world.paths.assign(id, route.steps);
    return true;
  }

  private goalOf(id: number): Point | null {
    const { store, grid } = this.world;
    const destination = { x: store.destX[id], y: store.destY[id] };
    const parked = this.occupancy.parkedBlockers(id);
    return findNearestFree(grid, destination, parked, NEAREST_FREE_RADIUS);
  }

  private route(id: number, goal: Point): PathResult {
    const blocked = this.occupancy.parkedBlockers(id);
    return findPath(this.world.grid, this.tileOf(id), goal, { blocked, closest: true });
  }

  private beginStep(id: number): boolean {
    const { store, paths } = this.world;
    const next = paths.next(id);
    const obstacle = this.obstacleOnStep(id, next);
    if (obstacle) return this.onBlocked(id, obstacle);
    this.occupancy.claim(id, next.x, next.y);
    store.stepping[id] = Stepping.Moving;
    store.blockedTicks[id] = 0;
    return true;
  }

  private obstacleOnStep(id: number, next: Point): Point | null {
    if (!this.occupancy.isFreeFor(id, next.x, next.y)) return next;
    const from = this.tileOf(id);
    if (next.x === from.x || next.y === from.y) return null;
    const parked = this.occupancy.parkedBlockers(id);
    const sides = [
      { x: next.x, y: from.y },
      { x: from.x, y: next.y },
    ];
    return sides.find(({ x, y }) => parked(x, y)) ?? null;
  }

  private onBlocked(id: number, obstacle: Point): boolean {
    const { store, paths } = this.world;
    store.blockedTicks[id]++;
    const waited = store.blockedTicks[id];
    if (waited >= GIVE_UP_TICKS) return this.finish(id);
    if (waited % BLOCK_PATIENCE !== 0) return false;
    const owner = this.occupancy.ownerAt(obstacle.x, obstacle.y);
    if (this.occupancy.isParked(owner)) {
      if (store.repaths[id] >= MAX_REPATHS) return this.finish(id);
      store.repaths[id]++;
      paths.clear(id);
    } else this.breaker.breakRing(id);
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
    if (store.stepping[id] === Stepping.ThenReplan) paths.clear(id);
    store.stepping[id] = Stepping.Idle;
    if (isMovingOrder(store.order[id]) && this.reachedGoal(id)) this.finish(id);
  }
}

export function createMovementSystem(speeds: Int32Array): (world: World) => void {
  return (world) => {
    const mover = new Mover(world, Occupancy.from(world), speeds);
    for (const id of world.store.alive()) mover.update(id);
  };
}
