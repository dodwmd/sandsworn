import { describe, expect, it } from "vitest";
import { Occupancy } from "../../src/sim/avoidance";
import { DeadlockBreaker } from "../../src/sim/deadlock";
import { NO_FLIERS } from "./support/noFliers";
import { makeSim, sendAlong, tile, unit } from "./support/orderFixture";

const LOOP = [
  [0, 0],
  [1, 0],
  [2, 0],
  [3, 0],
  [4, 0],
  [4, 1],
  [3, 1],
  [2, 1],
  [1, 1],
  [0, 1],
] as const;

describe("the ring breaker on a long loop", () => {
  it("turns a ring of ten standing units one tile along", () => {
    const sim = makeSim(undefined, 8);
    const ids = LOOP.map(([x, y]) => unit(sim, x, y));
    ids.forEach((id, index) => {
      const [x, y] = LOOP[(index + 1) % LOOP.length];
      sendAlong(sim, id, { x, y });
    });
    const occupancy = Occupancy.from(sim.world, [], NO_FLIERS);
    new DeadlockBreaker(sim.world, occupancy).breakRing(ids[0]);
    ids.forEach((id, index) => {
      expect(tile(sim, id)).toEqual(LOOP[(index + 1) % LOOP.length]);
    });
  });
});
