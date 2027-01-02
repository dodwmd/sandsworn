import { describe, expect, it } from "vitest";
import { Occupancy } from "../../src/sim/avoidance";
import { BlockPolicy, Verdict } from "../../src/sim/blocking";
import { NO_FLIERS } from "./support/noFliers";
import { makeSim, order, sendAlong, unit } from "./support/orderFixture";

const GIVE_UP_TICKS = 1200;

function waiterBehindParkedUnit(): {
  policy: BlockPolicy;
  waiter: number;
  blockedTicks: Uint16Array;
} {
  const sim = makeSim(undefined, 8);
  const waiter = unit(sim, 0, 0);
  const held = unit(sim, 1, 0);
  order(sim, { type: "holdPosition", unitIds: [held] });
  sendAlong(sim, waiter, { x: 1, y: 0 });
  const occupancy = Occupancy.from(sim.world, [], NO_FLIERS);
  return {
    policy: new BlockPolicy(sim.world, occupancy),
    waiter,
    blockedTicks: sim.world.store.blockedTicks,
  };
}

describe("giving up behind a stalled chain", () => {
  it("keeps waiting until the 1200th blocked tick", () => {
    const { policy, waiter, blockedTicks } = waiterBehindParkedUnit();
    blockedTicks[waiter] = GIVE_UP_TICKS - 3;
    expect(policy.resolve(waiter, { x: 1, y: 0 })).toBe(Verdict.Wait);
    expect(policy.resolve(waiter, { x: 1, y: 0 })).toBe(Verdict.Wait);
  });

  it("gives up on the 1200th blocked tick even with repaths to spare", () => {
    const { policy, waiter, blockedTicks } = waiterBehindParkedUnit();
    blockedTicks[waiter] = GIVE_UP_TICKS - 1;
    expect(policy.resolve(waiter, { x: 1, y: 0 })).toBe(Verdict.GiveUp);
  });
});
