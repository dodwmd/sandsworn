import { describe, expect, it } from "vitest";
import { Occupancy } from "../../src/sim/avoidance";
import { DeadlockBreaker } from "../../src/sim/deadlock";
import { ONE } from "../../src/sim/fixed";
import { Order, Stepping } from "../../src/sim/orderState";
import { NO_FLIERS } from "./support/noFliers";
import { makeSim, tile, unit } from "./support/orderFixture";
import type { Sim } from "../../src/sim/tick";

const NO_STRUCTURES: never[] = [];

function sendAlong(sim: Sim, id: number, step: { x: number; y: number }): void {
  const { store, paths } = sim.world;
  store.order[id] = Order.Move;
  store.destX[id] = step.x;
  store.destY[id] = step.y;
  paths.assign(id, [step]);
}

describe("the ring breaker", () => {
  it("leaves a unit that is mid-step on its last tile out of a ring", () => {
    const sim = makeSim(undefined, 8);
    const queued = unit(sim, 0, 1);
    const walker = unit(sim, 1, 1);
    const parked = unit(sim, 2, 1);
    sendAlong(sim, queued, { x: 1, y: 1 });
    sendAlong(sim, walker, { x: 2, y: 1 });
    sendAlong(sim, parked, { x: 0, y: 1 });
    sim.world.store.x[walker] += ONE / 2;
    sim.world.store.stepping[walker] = Stepping.Moving;
    const occupancy = Occupancy.from(sim.world, NO_STRUCTURES, NO_FLIERS);
    new DeadlockBreaker(sim.world, occupancy).breakRing(queued);
    expect(sim.world.paths.exhausted(walker)).toBe(false);
    expect(tile(sim, queued)).toEqual([0, 1]);
    expect(tile(sim, parked)).toEqual([2, 1]);
    expect(() => Occupancy.from(sim.world, NO_STRUCTURES, NO_FLIERS)).not.toThrow();
  });

  it("leaves a unit that was given a new order mid-step out of a ring", () => {
    const sim = makeSim(undefined, 8);
    const queued = unit(sim, 0, 1);
    const walker = unit(sim, 1, 1);
    const parked = unit(sim, 2, 1);
    sendAlong(sim, queued, { x: 1, y: 1 });
    sendAlong(sim, walker, { x: 2, y: 1 });
    sendAlong(sim, parked, { x: 0, y: 1 });
    sim.world.store.x[walker] += ONE / 2;
    sim.world.store.stepping[walker] = Stepping.ThenReplan;
    const occupancy = Occupancy.from(sim.world, NO_STRUCTURES, NO_FLIERS);
    new DeadlockBreaker(sim.world, occupancy).breakRing(queued);
    expect(sim.world.paths.exhausted(walker)).toBe(false);
    expect(tile(sim, queued)).toEqual([0, 1]);
    expect(tile(sim, parked)).toEqual([2, 1]);
    expect(() => Occupancy.from(sim.world, NO_STRUCTURES, NO_FLIERS)).not.toThrow();
  });

  it("names each tile after the unit now standing on it once a ring has turned", () => {
    const sim = makeSim(undefined, 8);
    const first = unit(sim, 0, 1);
    const second = unit(sim, 1, 1);
    sendAlong(sim, first, { x: 1, y: 1 });
    sendAlong(sim, second, { x: 0, y: 1 });
    const occupancy = Occupancy.from(sim.world, NO_STRUCTURES, NO_FLIERS);
    new DeadlockBreaker(sim.world, occupancy).breakRing(first);
    expect(occupancy.ownerAt(1, 1)).toBe(first);
    expect(occupancy.ownerAt(0, 1)).toBe(second);
    expect(occupancy.holdCount(1, 1)).toBe(1);
    expect(occupancy.holdCount(0, 1)).toBe(1);
  });

  it("still rotates a ring of units that are all standing", () => {
    const sim = makeSim(undefined, 8);
    const first = unit(sim, 0, 1);
    const second = unit(sim, 1, 1);
    sendAlong(sim, first, { x: 1, y: 1 });
    sendAlong(sim, second, { x: 0, y: 1 });
    const occupancy = Occupancy.from(sim.world, NO_STRUCTURES, NO_FLIERS);
    new DeadlockBreaker(sim.world, occupancy).breakRing(first);
    expect(tile(sim, first)).toEqual([1, 1]);
    expect(tile(sim, second)).toEqual([0, 1]);
  });
});
