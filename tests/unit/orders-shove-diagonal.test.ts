import { describe, expect, it } from "vitest";
import type { Sim } from "../../src/sim/tick";
import { FAST_DEF, SLOW_DEF, mixedSpeedSim, spawnUnit } from "./support/mixedSpeed";
import { order, tile } from "./support/orderFixture";

const SIZE = 5;
const OPEN_TILES = ["0,0", "1,0", "2,0", "1,1", "2,1", "3,1"];
const FRIEND_TILE = { x: 2, y: 1 };
const GOAL = { x: 3, y: 1 };
const SIDE_TILES = [
  { x: 2, y: 0 },
  { x: 1, y: 1 },
];
const SETTLE_TICKS = 150;

function pocket(): Sim {
  const sim = mixedSpeedSim(SIZE);
  for (let y = 0; y < SIZE; y++) {
    for (let x = 0; x < SIZE; x++) {
      if (OPEN_TILES.includes(`${String(x)},${String(y)}`)) continue;
      order(sim, { type: "holdPosition", unitIds: [spawnUnit(sim, SLOW_DEF, x, y)] });
    }
  }
  return sim;
}

describe("a diagonal shove step keeps the side check", () => {
  it("reaches the goal through the friend when both side tiles stay clear", () => {
    const sim = pocket();
    const mover = spawnUnit(sim, SLOW_DEF, 0, 0);
    spawnUnit(sim, SLOW_DEF, FRIEND_TILE.x, FRIEND_TILE.y);
    order(sim, { type: "move", unitIds: [mover], x: GOAL.x, y: GOAL.y });
    for (let tick = 0; tick < SETTLE_TICKS; tick++) sim.step();
    expect(tile(sim, mover)).toEqual([GOAL.x, GOAL.y]);
  });

  it("does not squeeze past a unit that parked on a side tile after the plan", () => {
    const sim = pocket();
    const mover = spawnUnit(sim, SLOW_DEF, 0, 0);
    const friend = spawnUnit(sim, SLOW_DEF, FRIEND_TILE.x, FRIEND_TILE.y);
    order(sim, { type: "move", unitIds: [mover], x: GOAL.x, y: GOAL.y });
    sim.step();
    const guards = SIDE_TILES.map(({ x, y }) => spawnUnit(sim, FAST_DEF, x, y));
    order(sim, { type: "holdPosition", unitIds: guards });
    for (let tick = 0; tick < SETTLE_TICKS; tick++) sim.step();
    expect(tile(sim, friend)).toEqual([FRIEND_TILE.x, FRIEND_TILE.y]);
    expect(tile(sim, mover)).toEqual([1, 0]);
  });

  it.each([
    { guard: { x: 2, y: 0 }, friendEnds: { x: 1, y: 1 } },
    { guard: { x: 1, y: 1 }, friendEnds: { x: 2, y: 0 } },
  ])("crosses straight instead when only $guard parked after the plan", ({ guard, friendEnds }) => {
    const sim = pocket();
    const mover = spawnUnit(sim, SLOW_DEF, 0, 0);
    const friend = spawnUnit(sim, SLOW_DEF, FRIEND_TILE.x, FRIEND_TILE.y);
    order(sim, { type: "move", unitIds: [mover], x: GOAL.x, y: GOAL.y });
    sim.step();
    const parked = spawnUnit(sim, FAST_DEF, guard.x, guard.y);
    order(sim, { type: "holdPosition", unitIds: [parked] });
    for (let tick = 0; tick < SETTLE_TICKS; tick++) sim.step();
    expect(tile(sim, mover)).toEqual([GOAL.x, GOAL.y]);
    expect(tile(sim, friend)).toEqual([friendEnds.x, friendEnds.y]);
  });
});
