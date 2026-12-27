import { FREE, type Occupancy } from "./avoidance";
import { DeadlockBreaker } from "./deadlock";
import { Stepping } from "./orderState";
import type { Point } from "./pathfinding";
import type { World } from "./world";

const BLOCK_PATIENCE = 3;
const MAX_REPATHS = 4;
const GIVE_UP_TICKS = 1200;
const AGING_TICKS = 30;
const STALLED = -2;
const PROGRESSING = -3;
const ON_TRAIL = -4;

export const Verdict = { Wait: 0, GiveUp: 1 } as const;

export class BlockPolicy {
  private readonly breaker: DeadlockBreaker;
  private readonly verdicts = new Map<number, number>();

  constructor(
    private readonly world: World,
    private readonly occupancy: Occupancy,
  ) {
    this.breaker = new DeadlockBreaker(world, occupancy);
  }

  hasMoved(id: number): boolean {
    return this.breaker.hasMoved(id);
  }

  resolve(id: number, obstacle: Point): number {
    const owner = this.occupancy.ownerAt(obstacle.x, obstacle.y);
    if (this.occupancy.isWaiter(owner)) return this.yieldTo(id, owner);
    this.world.store.waitedTicks[id]++;
    if (this.isOlderThan(id, owner)) return this.yieldTo(id, owner);
    if (!this.isStalled(owner)) return Verdict.Wait;
    const { blockedTicks } = this.world.store;
    const waited = ++blockedTicks[id];
    if (waited >= GIVE_UP_TICKS) return Verdict.GiveUp;
    if (waited % BLOCK_PATIENCE !== 0) return Verdict.Wait;
    return this.unblock(id, owner);
  }

  private yieldTo(id: number, other: number): number {
    this.breaker.exchange(id, other);
    return Verdict.Wait;
  }

  private isOlderThan(id: number, owner: number): boolean {
    const { waitedTicks } = this.world.store;
    const aged = waitedTicks[id] >= AGING_TICKS && waitedTicks[id] % BLOCK_PATIENCE === 0;
    return (
      aged &&
      owner !== FREE &&
      this.occupancy.isStanding(owner) &&
      !this.occupancy.isParked(owner) &&
      waitedTicks[owner] + 1 < waitedTicks[id]
    );
  }

  private unblock(id: number, owner: number): number {
    const { store, paths } = this.world;
    if (!this.occupancy.isParked(owner)) {
      this.breaker.breakRing(id);
      return Verdict.Wait;
    }
    if (store.repaths[id] >= MAX_REPATHS) return Verdict.GiveUp;
    store.repaths[id]++;
    paths.clear(id);
    return Verdict.Wait;
  }

  private isStalled(blocker: number): boolean {
    const trail: number[] = [];
    const stalled = this.follow(blocker, trail);
    for (const node of trail) this.verdicts.set(node, stalled ? STALLED : PROGRESSING);
    return stalled;
  }

  private follow(start: number, trail: number[]): boolean {
    let link = start;
    while (link >= 0) {
      const known = this.verdicts.get(link);
      if (known !== undefined) return known !== PROGRESSING;
      this.verdicts.set(link, ON_TRAIL);
      trail.push(link);
      link = this.linkFrom(link);
    }
    return link === STALLED;
  }

  private linkFrom(node: number): number {
    if (this.occupancy.isParked(node)) return STALLED;
    if (this.world.store.stepping[node] !== Stepping.Idle) return PROGRESSING;
    return this.waitingOn(node);
  }

  private waitingOn(id: number): number {
    const { paths } = this.world;
    if (paths.exhausted(id)) return FREE;
    const tile = paths.next(id);
    return this.occupancy.ownerAt(tile.x, tile.y);
  }
}
