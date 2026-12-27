import type { EntityStore } from "./entities";

export const MAX_RETRIES = 3;
export const POLL_TICKS = 10;
export const YIELD_TICKS = 30;

export class HarvestGiveUp {
  private readonly failed: readonly Int32Array[];

  constructor(private readonly store: EntityStore) {
    this.failed = [store.failedFirst, store.failedSecond, store.failedThird];
  }

  startLeg(id: number): void {
    this.store.retries[id] = 0;
  }

  recordFailure(id: number, target: number): boolean {
    const used = this.store.retries[id];
    const hasBudget = used < MAX_RETRIES;
    if (hasBudget) this.failed[used][id] = target;
    this.store.retries[id] = Math.min(used + 1, MAX_RETRIES + 1);
    return hasBudget;
  }

  failedTargets(id: number): number[] {
    return this.failed.slice(0, this.store.retries[id]).map((column) => column[id]);
  }

  beginWait(id: number): void {
    this.store.timer[id] = POLL_TICKS;
  }

  mustYield(id: number): boolean {
    return this.store.blockedTicks[id] >= YIELD_TICKS;
  }

  pollDue(id: number): boolean {
    if (--this.store.timer[id] > 0) return false;
    this.beginWait(id);
    return true;
  }
}
