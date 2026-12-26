import { FREE, type Occupancy } from "./avoidance";
import { DeadlockBreaker } from "./deadlock";
import { Stepping } from "./orderState";
import type { Point } from "./pathfinding";
import type { World } from "./world";

const BLOCK_PATIENCE = 3;
const MAX_REPATHS = 4;
const GIVE_UP_TICKS = 1200;
const STALLED = -2;
const PROGRESSING = -3;

export const Verdict = { Wait: 0, GiveUp: 1 } as const;

export class BlockPolicy {
  private readonly breaker: DeadlockBreaker;
  private readonly knownVerdicts = new Map<number, boolean>();

  constructor(
    private readonly world: World,
    private readonly occupancy: Occupancy,
  ) {
    this.breaker = new DeadlockBreaker(world, occupancy);
  }

  resolve(id: number, obstacle: Point): number {
    const owner = this.occupancy.ownerAt(obstacle.x, obstacle.y);
    if (!this.isStalled(id, owner)) return Verdict.Wait;
    const { blockedTicks } = this.world.store;
    const waited = ++blockedTicks[id];
    if (waited >= GIVE_UP_TICKS) return Verdict.GiveUp;
    if (waited % BLOCK_PATIENCE !== 0) return Verdict.Wait;
    return this.unblock(id, owner);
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

  private isStalled(id: number, blocker: number): boolean {
    const chain: number[] = [];
    const seen = new Set([id]);
    let link = blocker;
    while (link >= 0) {
      const known = this.knownVerdicts.get(link);
      if (known !== undefined) {
        link = known ? STALLED : PROGRESSING;
        continue;
      }
      seen.add(link);
      chain.push(link);
      link = this.linkFrom(link, seen);
    }
    for (const node of chain) this.knownVerdicts.set(node, link === STALLED);
    return link === STALLED;
  }

  private linkFrom(node: number, seen: ReadonlySet<number>): number {
    if (this.occupancy.isParked(node)) return STALLED;
    if (this.world.store.stepping[node] !== Stepping.Idle) return PROGRESSING;
    const next = this.waitingOn(node);
    if (next === FREE) return PROGRESSING;
    return seen.has(next) ? STALLED : next;
  }

  private waitingOn(id: number): number {
    const { paths } = this.world;
    if (!paths.has(id) || paths.exhausted(id)) return FREE;
    const tile = paths.next(id);
    return this.occupancy.ownerAt(tile.x, tile.y);
  }
}
