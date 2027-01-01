import { describe, expect, it } from "vitest";
import { Order } from "../../src/sim/orderState";
import type { Sim } from "../../src/sim/tick";
import { makeSim, order, shippedSpeed, tile, unit } from "./support/orderFixture";

const INFANTRY = shippedSpeed("infantry");
const LENGTH = 20;
const ROW = 5;
const FRIENDS = 12;
const TICK_CAP = 2000;

function corridor(friends: number): { sim: Sim; mover: number } {
  const sim = makeSim(INFANTRY, LENGTH);
  for (const row of [ROW - 1, ROW + 1]) {
    for (let x = 0; x < LENGTH; x++) {
      order(sim, { type: "holdPosition", unitIds: [unit(sim, x, row)] });
    }
  }
  const mover = unit(sim, 0, ROW);
  for (let i = 0; i < friends; i++) unit(sim, 2 + i, ROW);
  order(sim, { type: "move", unitIds: [mover], x: LENGTH - 1, y: ROW });
  return { sim, mover };
}

function ticksToCross(friends: number): number {
  const { sim, mover } = corridor(friends);
  let ticks = 0;
  while (sim.world.store.order[mover] !== Order.Idle || ticks === 0) {
    sim.step();
    ticks++;
    if (ticks >= TICK_CAP) throw new Error("the mover never arrived");
  }
  expect(tile(sim, mover)).toEqual([LENGTH - 1, ROW]);
  return ticks;
}

describe("pace through idle friends", () => {
  it("is never faster than the same corridor with no friends in it", () => {
    expect(ticksToCross(FRIENDS)).toBeGreaterThanOrEqual(ticksToCross(0));
  });
});
