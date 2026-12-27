import { describe, expect, it } from "vitest";
import { Occupancy } from "../../src/sim/avoidance";
import { BlockPolicy, Verdict } from "../../src/sim/blocking";
import { ONE } from "../../src/sim/fixed";
import { makeSim, sendAlong, tile, unit } from "./support/orderFixture";
import { NO_FLIERS } from "./support/noFliers";
import type { Sim } from "../../src/sim/tick";

interface Pair {
  sim: Sim;
  mover: number;
  ahead: number;
  policy: BlockPolicy;
}

function pair(): Pair {
  const sim = makeSim(ONE, 10);
  const ahead = unit(sim, 4, 5);
  const mover = unit(sim, 3, 5);
  sendAlong(sim, ahead, [
    { x: 5, y: 5 },
    { x: 6, y: 5 },
  ]);
  sendAlong(sim, mover, [
    { x: 4, y: 5 },
    { x: 5, y: 5 },
  ]);
  const policy = new BlockPolicy(sim.world, Occupancy.from(sim.world, [], NO_FLIERS));
  return { sim, mover, ahead, policy };
}

function blockFor(pairOf: Pair, ticks: number): void {
  for (let tick = 0; tick < ticks; tick++) pairOf.policy.resolve(pairOf.mover, { x: 4, y: 5 });
}

describe("aging: a unit that has waited longest is served first", () => {
  it("exchanges with a standing unit that has waited less, at a patience tick after the aging limit", () => {
    const setup = pair();
    setup.sim.world.store.waitedTicks[setup.mover] = 27;
    blockFor(setup, 2);
    expect(tile(setup.sim, setup.mover)).toEqual([3, 5]);
    blockFor(setup, 1);
    expect(tile(setup.sim, setup.mover)).toEqual([4, 5]);
    expect(tile(setup.sim, setup.ahead)).toEqual([3, 5]);
  });

  it("does not exchange before the aging limit", () => {
    const setup = pair();
    setup.sim.world.store.waitedTicks[setup.mover] = 26;
    blockFor(setup, 3);
    expect(tile(setup.sim, setup.mover)).toEqual([3, 5]);
  });

  it("does not exchange at a tick that is not a patience tick", () => {
    const setup = pair();
    setup.sim.world.store.waitedTicks[setup.mover] = 30;
    blockFor(setup, 1);
    expect(tile(setup.sim, setup.mover)).toEqual([3, 5]);
  });

  it("does not exchange with a unit that has waited longer, or one tick less", () => {
    const longer = pair();
    longer.sim.world.store.waitedTicks[longer.mover] = 99;
    longer.sim.world.store.waitedTicks[longer.ahead] = 500;
    blockFor(longer, 6);
    expect(tile(longer.sim, longer.mover)).toEqual([3, 5]);
    const close = pair();
    close.sim.world.store.waitedTicks[close.mover] = 99;
    close.sim.world.store.waitedTicks[close.ahead] = 101;
    blockFor(close, 3);
    expect(tile(close.sim, close.mover)).toEqual([3, 5]);
  });

  it("does not exchange with a unit that is halfway through a step", () => {
    const setup = pair();
    setup.sim.world.store.waitedTicks[setup.mover] = 99;
    setup.sim.world.store.stepping[setup.ahead] = 1;
    blockFor(setup, 3);
    expect(tile(setup.sim, setup.mover)).toEqual([3, 5]);
  });

  it("does not exchange with a parked unit", () => {
    const setup = pair();
    setup.sim.world.store.waitedTicks[setup.mover] = 99;
    setup.sim.world.store.order[setup.ahead] = 0;
    blockFor(setup, 3);
    expect(tile(setup.sim, setup.mover)).toEqual([3, 5]);
  });

  it("sends the unit it exchanged with back along its own route", () => {
    const setup = pair();
    setup.sim.world.store.waitedTicks[setup.mover] = 99;
    blockFor(setup, 3);
    const { paths } = setup.sim.world;
    expect(paths.next(setup.ahead)).toEqual({ x: 4, y: 5 });
    expect(paths.next(setup.mover)).toEqual({ x: 5, y: 5 });
  });

  it("lets a unit that is sent back continue when its next tile is the one it was sent to", () => {
    const setup = pair();
    sendAlong(setup.sim, setup.ahead, [
      { x: 3, y: 5 },
      { x: 2, y: 5 },
    ]);
    setup.sim.world.store.waitedTicks[setup.mover] = 99;
    blockFor(setup, 3);
    expect(setup.sim.world.paths.next(setup.ahead)).toEqual({ x: 2, y: 5 });
  });

  it("reports a wait while it exchanges", () => {
    const setup = pair();
    setup.sim.world.store.waitedTicks[setup.mover] = 99;
    blockFor(setup, 2);
    expect(setup.policy.resolve(setup.mover, { x: 4, y: 5 })).toBe(Verdict.Wait);
  });

  describe("aging: details of an exchange", () => {
    it("exchanges with a unit that has waited two ticks less", () => {
      const setup = pair();
      setup.sim.world.store.waitedTicks[setup.mover] = 99;
      setup.sim.world.store.waitedTicks[setup.ahead] = 100;
      blockFor(setup, 3);
      expect(tile(setup.sim, setup.mover)).toEqual([4, 5]);
    });

    it("starts the mover's blocked count afresh", () => {
      const setup = pair();
      setup.sim.world.store.waitedTicks[setup.mover] = 99;
      setup.sim.world.store.blockedTicks[setup.mover] = 7;
      blockFor(setup, 3);
      expect(setup.sim.world.store.blockedTicks[setup.mover]).toBe(0);
    });

    it("copes with a unit whose path is already exhausted", () => {
      const setup = pair();
      setup.sim.world.paths.advance(setup.ahead);
      setup.sim.world.paths.advance(setup.ahead);
      setup.sim.world.store.waitedTicks[setup.mover] = 99;
      blockFor(setup, 3);
      expect(tile(setup.sim, setup.mover)).toEqual([4, 5]);
    });

    it("moves neither unit again in the tick of the exchange", () => {
      const sim = makeSim(ONE, 10);
      const mover = unit(sim, 3, 5);
      const ahead = unit(sim, 4, 5);
      unit(sim, 5, 5);
      sendAlong(sim, ahead, [
        { x: 5, y: 5 },
        { x: 6, y: 5 },
      ]);
      sendAlong(sim, mover, [
        { x: 4, y: 5 },
        { x: 5, y: 5 },
      ]);
      sim.world.store.waitedTicks[mover] = 101;
      sim.step();
      expect(tile(sim, mover)).toEqual([4, 5]);
      expect(tile(sim, ahead)).toEqual([3, 5]);
    });
  });
});

describe("the blocked count only runs behind a stalled chain", () => {
  it("does not count while the unit in front is halfway through a step", () => {
    const setup = pair();
    setup.sim.world.store.stepping[setup.ahead] = 1;
    const policy = new BlockPolicy(setup.sim.world, Occupancy.from(setup.sim.world, [], NO_FLIERS));
    for (let tick = 0; tick < 10; tick++) policy.resolve(setup.mover, { x: 4, y: 5 });
    expect(setup.sim.world.store.blockedTicks[setup.mover]).toBe(0);
    expect(setup.sim.world.store.waitedTicks[setup.mover]).toBe(10);
  });

  it("counts behind a parked unit", () => {
    const setup = pair();
    setup.sim.world.store.order[setup.ahead] = 0;
    blockFor(setup, 2);
    expect(setup.sim.world.store.blockedTicks[setup.mover]).toBe(2);
  });
});
