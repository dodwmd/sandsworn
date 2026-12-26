import { describe, expect, it } from "vitest";
import { EntityStore } from "../../src/sim/entities";
import { HarvestGiveUp, MAX_RETRIES, POLL_TICKS } from "../../src/sim/harvestGiveUp";

function setup(): { store: EntityStore; policy: HarvestGiveUp; id: number } {
  const store = new EntityStore(4);
  return { store, policy: new HarvestGiveUp(store), id: store.alloc() };
}

describe("the policy constants", () => {
  it("allow three re-picks and a poll every 10 ticks", () => {
    expect([MAX_RETRIES, POLL_TICKS]).toEqual([3, 10]);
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

  it("starts a leg with no failures", () => {
    const { store, policy, id } = setup();
    policy.recordFailure(id, 3);
    policy.startLeg(id);
    expect(policy.failedTargets(id)).toEqual([]);
    expect(store.retries[id]).toBe(0);
  });
});

describe("the wait timer", () => {
  it("falls due once per poll interval", () => {
    const { policy, id } = setup();
    policy.beginWait(id);
    const due = Array.from({ length: 2 * POLL_TICKS }, () => policy.pollDue(id));
    expect(due.indexOf(true)).toBe(POLL_TICKS - 1);
    expect(due.lastIndexOf(true)).toBe(2 * POLL_TICKS - 1);
    expect(due.filter(Boolean)).toHaveLength(2);
  });

  it("starts a full interval when a wait begins", () => {
    const { store, policy, id } = setup();
    store.timer[id] = 3;
    policy.beginWait(id);
    expect(store.timer[id]).toBe(POLL_TICKS);
  });

  it("falls due when the timer is already spent", () => {
    const { store, policy, id } = setup();
    store.timer[id] = 0;
    expect(policy.pollDue(id)).toBe(true);
    expect(store.timer[id]).toBe(POLL_TICKS);
  });
});
