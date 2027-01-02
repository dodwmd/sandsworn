import { describe, expect, it, vi } from "vitest";
import { Occupancy } from "../../src/sim/avoidance";
import { DeadlockBreaker } from "../../src/sim/deadlock";
import { NO_FLIERS } from "./support/noFliers";
import { makeSim, order, sendAlong, tile, unit } from "./support/orderFixture";

const CHAIN = 300;
const LOOKUPS_PER_UNIT = 4;

describe("the ring breaker on a jammed chain", () => {
  it("looks up a blocker a linear number of times for a whole waiting chain", () => {
    const sim = makeSim(undefined, CHAIN + 10, 1);
    const ids = Array.from({ length: CHAIN }, (_, x) => unit(sim, x, 0));
    const front = unit(sim, CHAIN, 0);
    order(sim, { type: "holdPosition", unitIds: [front] });
    ids.forEach((id, x) => {
      sendAlong(sim, id, { x: x + 1, y: 0 });
    });
    const occupancy = Occupancy.from(sim.world, [], NO_FLIERS);
    const lookups = vi.spyOn(occupancy, "ownerAt");
    const breaker = new DeadlockBreaker(sim.world, occupancy);
    for (const id of ids) breaker.breakRing(id);
    expect(lookups.mock.calls.length).toBeLessThan(CHAIN * LOOKUPS_PER_UNIT);
  });

  it("does not turn a ring for a unit that only leads into it", () => {
    const sim = makeSim(undefined, 8);
    const lead = unit(sim, 0, 1);
    const a = unit(sim, 1, 1);
    const b = unit(sim, 2, 1);
    const c = unit(sim, 2, 2);
    sendAlong(sim, lead, { x: 1, y: 1 });
    sendAlong(sim, a, { x: 2, y: 1 });
    sendAlong(sim, b, { x: 2, y: 2 });
    sendAlong(sim, c, { x: 1, y: 1 });
    const breaker = new DeadlockBreaker(sim.world, Occupancy.from(sim.world, [], NO_FLIERS));
    breaker.breakRing(lead);
    expect([lead, a, b, c].map((id) => tile(sim, id))).toEqual([
      [0, 1],
      [1, 1],
      [2, 1],
      [2, 2],
    ]);
    breaker.breakRing(a);
    expect([lead, a, b, c].map((id) => tile(sim, id))).toEqual([
      [0, 1],
      [2, 1],
      [2, 2],
      [1, 1],
    ]);
  });
});
