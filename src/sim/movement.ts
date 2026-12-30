import { Occupancy, stepOrigin } from "./avoidance";
import { BlockPolicy, Verdict } from "./blocking";
import { ONE, fmul, fromInt, fsqrt, toInt } from "./fixed";
import type { FlierLookup } from "./fliers";
import type { Footprint } from "./footprints";
import { NEAREST_FREE_RADIUS } from "./goals";
import { findNearestFree } from "./nearestFree";
import { findPath, type PathResult, type Point } from "./pathfinding";
import { Order, Stepping, isMovingOrder } from "./orderState";
import { applyOrder } from "./orders";
import { swapPlaces } from "./swapPlaces";
import type { Sim } from "./tick";
import type { World } from "./world";

const SQRT_TWO = fsqrt(fromInt(2));
const SQRT_HALF = fsqrt(ONE >> 1);
export const PLANS_PER_TICK = 8;

class Mover {
  private plansLeft = PLANS_PER_TICK;
  private readonly policy: BlockPolicy;

  constructor(
    private readonly world: World,
    private readonly occupancy: Occupancy,
    private readonly speeds: Int32Array,
    private readonly isFlier: FlierLookup,
  ) {
    this.policy = new BlockPolicy(world, occupancy);
  }

  update(id: number): void {
    if (this.isFlier(this.world.store.def[id])) return;
    const speed = this.speedOf(id);
    if (speed === 0) this.settleImmobile(id);
    else this.run(id, speed);
  }

  private settleImmobile(id: number): void {
    if (isMovingOrder(this.world.store.order[id])) this.finish(id);
  }

  private speedOf(id: number): number {
    const def = this.world.store.def[id];
    if (def < 0 || def >= this.speeds.length) {
      throw new Error(`def ${String(def)} has no entry in the speed table`);
    }
    return this.speeds[def];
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
    if (!paths.has(id) && !this.plan(id)) return false;
    return this.reachedGoal(id) ? this.finish(id) : this.beginStep(id);
  }

  private reachedGoal(id: number): boolean {
    const { paths } = this.world;
    return paths.has(id) && paths.exhausted(id);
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
    return this.shoveFirstStep(id, this.routeThroughFriends(id, goal));
  }

  private solidBlockers(id: number): (x: number, y: number) => boolean {
    return this.occupancy.solidBlockers(id, (other) => this.canShove(id, other));
  }

  private shovableFriends(id: number): (x: number, y: number) => boolean {
    const parked = this.occupancy.parkedBlockers(id);
    return (x, y) => parked(x, y) && this.canShove(id, this.occupancy.ownerAt(x, y));
  }

  private routeThroughFriends(id: number, goal: Point): PathResult {
    return findPath(this.world.grid, this.tileOf(id), goal, {
      blocked: this.solidBlockers(id),
      soft: this.shovableFriends(id),
      closest: true,
    });
  }

  private canShove(id: number, other: number): boolean {
    return this.occupancy.isIdleFriend(id, other) && this.speedOf(other) > 0;
  }

  private shoveFirstStep(id: number, route: PathResult): PathResult {
    const [first, ...rest] = route.steps;
    if (first === undefined) return route;
    const other = this.occupancy.ownerAt(first.x, first.y);
    if (other < 0 || !this.canShove(id, other)) return route;
    swapPlaces(this.world, this.occupancy, id, other);
    return { reachable: true, steps: rest };
  }

  private shoveThrough(id: number, next: Point, obstacle: Point): boolean {
    const other = this.occupancy.ownerAt(next.x, next.y);
    const isNext = obstacle.x === next.x && obstacle.y === next.y;
    if (!isNext || other < 0 || !this.canShove(id, other) || !this.needsShove(id, next))
      return false;
    swapPlaces(this.world, this.occupancy, id, other);
    this.world.paths.advance(id);
    if (this.reachedGoal(id)) this.finish(id);
    return true;
  }

  private needsShove(id: number, next: Point): boolean {
    const goal = this.goalOf(id);
    const first = goal ? this.routeThroughFriends(id, goal).steps.at(0) : undefined;
    return first?.x === next.x && first.y === next.y;
  }

  private beginStep(id: number): boolean {
    const { store, paths } = this.world;
    const next = paths.next(id);
    const obstacle = this.obstacleOnStep(id, next);
    if (obstacle)
      return this.shoveThrough(id, next, obstacle) ? false : this.onBlocked(id, obstacle);
    this.occupancy.claim(id, next.x, next.y);
    store.stepping[id] = Stepping.Moving;
    store.blockedTicks[id] = 0;
    return true;
  }

  private obstacleOnStep(id: number, next: Point): Point | null {
    if (!this.occupancy.isFreeFor(id, next.x, next.y)) return next;
    const from = this.tileOf(id);
    const parked = this.occupancy.parkedBlockers(id);
    const sides = [
      { x: next.x, y: from.y },
      { x: from.x, y: next.y },
    ];
    return sides.find(({ x, y }) => parked(x, y)) ?? null;
  }

  private onBlocked(id: number, obstacle: Point): boolean {
    return this.policy.resolve(id, obstacle) === Verdict.GiveUp ? this.finish(id) : false;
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
    if (this.reachedGoal(id)) this.finish(id);
  }
}

function createMovementSystem(
  speeds: Int32Array,
  footprints: readonly Footprint[],
  isFlier: FlierLookup,
): (world: World) => void {
  return (world) => {
    const mover = new Mover(world, Occupancy.from(world, footprints, isFlier), speeds, isFlier);
    for (const id of world.store.alive()) mover.update(id);
  };
}

export function installMovement(
  sim: Sim,
  speeds: Int32Array,
  footprints: readonly Footprint[],
  isFlier: FlierLookup,
): void {
  sim.systems.push(createMovementSystem(speeds, footprints, isFlier));
  sim.handlers.push((world, _player, command) => {
    applyOrder(world, command, { footprints, isFlier });
    return null;
  });
}
