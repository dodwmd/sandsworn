import { describe, expect, it } from "vitest";
import { Order } from "../../src/sim/orderState";
import { makeSim, order, tile, unit } from "./support/orderFixture";

const CENTER = 20;
const FILLED_RADIUS = 11;

describe("settling beside a crowded destination", () => {
  it("looks a full ring of 12 tiles out when the nearer rings are parked", () => {
    const sim = makeSim(undefined, 41);
    for (let y = CENTER - FILLED_RADIUS; y <= CENTER + FILLED_RADIUS; y++) {
      for (let x = CENTER - FILLED_RADIUS; x <= CENTER + FILLED_RADIUS; x++) unit(sim, x, y);
    }
    const walker = unit(sim, 2, 2);
    order(sim, { type: "move", unitIds: [walker], x: CENTER, y: CENTER });
    for (let tick = 0; tick < 200; tick++) sim.step();
    const [x, y] = tile(sim, walker);
    expect(sim.world.store.order[walker]).toBe(Order.Idle);
    expect(Math.max(Math.abs(x - CENTER), Math.abs(y - CENTER))).toBe(FILLED_RADIUS + 1);
  });
});
