import { describe, expect, it } from "vitest";
import { EntityStore } from "../../src/sim/entities";
import {
  HarvestGiveUp,
  MAX_RETRIES,
  PATIENCE_TICKS,
  POLL_TICKS,
} from "../../src/sim/harvestGiveUp";

function setup(): { store: EntityStore; policy: HarvestGiveUp; id: number } {
  const store = new EntityStore(4);
  return { store, policy: new HarvestGiveUp(store), id: store.alloc() };
}

describe("the policy constants", () => {
  it("allow three re-picks, 1200 ticks of patience and a poll every 10 ticks", () => {
    expect([MAX_RETRIES, PATIENCE_TICKS, POLL_TICKS]).toEqual([3, 1200, 10]);
  });
});

describe("the failure ledger", () => {
  it("allows exactly MAX_RETRIES re-picks", () => {
    const { policy, id } = setup();
    const outcomes = Array.from({ length: MAX_RETRIES + 1 }, (_, i) =>
      policy.recordFailure(id, 10 + i),
    );
    expect(outcomes).toEqual([true, true, true, false]);
  });

  it("remembers the failed targets of the leg in order", () => {
    const { policy, id } = setup();
    policy.recordFailure(id, 7);
    policy.recordFailure(id, 0);
    expect(policy.failedTargets(id)).toEqual([7, 0]);
  });

  it("keeps only the targets of the budgeted failures once the budget is spent", () => {
    const { policy, id } = setup();
    for (const target of [5, 6, 7, 8]) policy.recordFailure(id, target);
    expect(policy.failedTargets(id)).toEqual([5, 6, 7]);
  });

  it("does not wrap the retry counter after many failures", () => {
    const { store, policy, id } = setup();
    for (let i = 0; i < 256; i++) policy.recordFailure(id, i);
    expect(store.retries[id]).toBeGreaterThan(MAX_RETRIES);
    expect(policy.recordFailure(id, 1)).toBe(false);
  });

  it("starts a leg with no failures and full patience", () => {
    const { store, policy, id } = setup();
    policy.recordFailure(id, 3);
    store.timer[id] = 4;
    policy.startLeg(id);
    expect(policy.failedTargets(id)).toEqual([]);
    expect(store.retries[id]).toBe(0);
    expect(store.timer[id]).toBe(PATIENCE_TICKS);
  });

  it("restarts the budget without refilling the patience", () => {
    const { store, policy, id } = setup();
    policy.recordFailure(id, 3);
    store.timer[id] = 42;
    policy.restartBudget(id);
    expect(store.retries[id]).toBe(0);
    expect(store.timer[id]).toBe(42);
  });
});

describe("patience", () => {
  it("is spent one tick at a time and reports a poll on every interval", () => {
    const { store, policy, id } = setup();
    store.timer[id] = 2 * POLL_TICKS + 1;
    expect(policy.spendPatience(id)).toBe("poll");
    expect(policy.spendPatience(id)).toBe("holding");
    store.timer[id] = POLL_TICKS + 1;
    expect(policy.spendPatience(id)).toBe("poll");
  });

  it("expires when the timer reaches zero", () => {
    const { store, policy, id } = setup();
    store.timer[id] = 2;
    expect(policy.spendPatience(id)).toBe("holding");
    expect(policy.spendPatience(id)).toBe("expired");
    expect(store.timer[id]).toBe(0);
  });

  it("is available while the timer is above zero", () => {
    const { store, policy, id } = setup();
    store.timer[id] = 1;
    expect(policy.hasPatience(id)).toBe(true);
    store.timer[id] = 0;
    expect(policy.hasPatience(id)).toBe(false);
  });
});
