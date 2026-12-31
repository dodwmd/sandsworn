import { Occupancy, stepOrigin } from "./avoidance";
import { BlockPolicy, Verdict } from "./blocking";
import { Crossing } from "./crossing";
import { ONE, fmul, fromInt, fsqrt, toInt } from "./fixed";
import type { FlierLookup } from "./fliers";
import type { Footprint } from "./footprints";
import { NEAREST_FREE_RADIUS } from "./goals";
import { findNearestFree } from "./nearestFree";
import { findPath, type PathResult, type Point } from "./pathfinding";
import { Order, Stepping, isMovingOrder } from "./orderState";
import { applyOrder } from "./orders";
import type { Sim } from "./tick";
import type { World } from "./world";

const SQRT_TWO = fsqrt(fromInt(2));
const SQRT_HALF = fsqrt(ONE >> 1);
export const PLANS_PER_TICK = 8;
const NO_FRIEND = -1;

class Mover {
  private plansLeft = PLANS_PER_TICK;
  private readonly policy: BlockPolicy;
  private readonly crossing: Crossing;

  constructor(
    private readonly world: World,
    private readonly occupancy: Occupancy,
    private readonly speeds: Int32Array,
    private readonly isFlier: FlierLookup,
  ) {
    this.policy = new BlockPolicy(world, occupancy);
    this.crossing = new Crossing(world, occupancy);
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
    const route = goal ? this.routeThroughFriends(id, goal) : null;
    if (!route?.reachable) return this.finish(id);
    const parked = this.occupancy.parkedBlockers(id);
    this.world.paths.assign(
      id,
      route.steps,
      route.steps.filter(({ x, y }) => parked(x, y)),
    );
    return true;
  }

  private goalOf(id: number): Point | null {
    const { store, grid } = this.world;
    const destination = { x: store.destX[id], y: store.destY[id] };
    const parked = this.occupancy.parkedBlockers(id);
    return findNearestFree(grid, destination, parked, NEAREST_FREE_RADIUS);
  }

  private solidBlockers(id: number): (x: number, y: number) => boolean {
    return this.occupancy.solidBlockers(id, (other) => this.canShove(id, other));
  }

  private routeThroughFriends(id: number, goal: Point): PathResult {
    return findPath(this.world.grid, this.tileOf(id), goal, {
      blocked: this.solidBlockers(id),
      soft: this.occupancy.parkedBlockers(id),
      closest: true,
    });
  }

  private canShove(id: number, other: number): boolean {
    return this.occupancy.isIdleFriend(id, other) && this.speedOf(other) > 0;
  }

  private friendOn(id: number, next: Point): number {
    const friend = this.occupancy.ownerAt(next.x, next.y);
    const planned = this.world.paths.isPlannedThroughFriend(id, next);
    return planned && this.canShove(id, friend) ? friend : NO_FRIEND;
  }

  private beginStep(id: number): boolean {
    const { store, paths } = this.world;
    const next = paths.next(id);
    const friend = this.friendOn(id, next);
    const obstacle = this.obstacleOnStep(id, next, friend !== NO_FRIEND);
    if (obstacle) return this.onBlocked(id, obstacle);
    if (friend !== NO_FRIEND) this.crossing.begin(id, friend, this.tileOf(id));
    this.occupancy.enter(id, next.x, next.y);
    store.stepping[id] = Stepping.Moving;
    store.blockedTicks[id] = 0;
    return true;
  }

  private obstacleOnStep(id: number, next: Point, crossing: boolean): Point | null {
    if (!crossing && !this.occupancy.isFreeFor(id, next.x, next.y)) return next;
    const from = this.tileOf(id);
    const parked = this.occupancy.parkedBlockers(id);
    const sides = [
      { x: next.x, y: from.y },
      { x: from.x, y: next.y },
    ];
    const isSide = ({ x, y }: Point): boolean => (x !== next.x || y !== next.y) && parked(x, y);
    return sides.find(isSide) ?? null;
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
    this.crossing.settle(id, origin, target);
    this.occupancy.leave(origin.x, origin.y);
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
