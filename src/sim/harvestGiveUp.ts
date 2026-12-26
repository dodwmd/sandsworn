import type { EntityStore } from "./entities";

export const MAX_RETRIES = 3;
export const PATIENCE_TICKS = 1200;
export const POLL_TICKS = 10;

export type Patience = "expired" | "poll" | "holding";

export class HarvestGiveUp {
  private readonly failed: readonly Int32Array[];

  constructor(private readonly store: EntityStore) {
    this.failed = [store.failedFirst, store.failedSecond, store.failedThird];
  }

  startLeg(id: number): void {
    this.restartBudget(id);
    this.store.timer[id] = PATIENCE_TICKS;
  }

  restartBudget(id: number): void {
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

  hasPatience(id: number): boolean {
    return this.store.timer[id] > 0;
  }

  spendPatience(id: number): Patience {
    const left = --this.store.timer[id];
    if (left <= 0) return "expired";
    return left % POLL_TICKS === 0 ? "poll" : "holding";
  }
}
