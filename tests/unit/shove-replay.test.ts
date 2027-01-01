import { describe, expect, it } from "vitest";
import { hashWorld } from "../../src/sim/hash";
import { Order } from "../../src/sim/orderState";
import { expectGolden, probeHashes } from "../golden/golden";
import { makeSim, order, tile, unit } from "./support/orderFixture";

const SIZE = 16;
const ROW = 5;
const TICKS = 60;
const FRIENDS = 6;
const SHOVE_PROBES = [1, 5, 20, TICKS - 1];

function play(): { hashes: string[]; mover: number; end: number[] } {
  const sim = makeSim(undefined, SIZE);
  for (const wallRow of [ROW - 1, ROW + 1]) {
    for (let x = 0; x < SIZE; x++) {
      order(sim, { type: "holdPosition", unitIds: [unit(sim, x, wallRow)] });
    }
  }
  const mover = unit(sim, 0, ROW);
  for (let i = 0; i < FRIENDS; i++) unit(sim, 2 + i, ROW);
  order(sim, { type: "move", unitIds: [mover], x: SIZE - 1, y: ROW });
  const hashes: string[] = [];
  for (let tick = 0; tick < TICKS; tick++) {
    sim.step();
    hashes.push(hashWorld(sim.world));
  }
  return { hashes, mover, end: [...tile(sim, mover), sim.world.store.order[mover]] };
}

describe("a unit shoving through a line of idle friends", () => {
  const first = play();

  it("gets through", () => {
    expect(first.end).toEqual([SIZE - 1, ROW, Order.Idle]);
  });

  it("replays to identical per-tick hashes", () => {
    expect(play().hashes).toEqual(first.hashes);
  });

  it("matches the pinned golden hashes", () => {
    expectGolden("shove.replay", probeHashes(first.hashes, SHOVE_PROBES));
  });
});
