import { describe, expect, it } from "vitest";
import type { Sim } from "../../src/sim/tick";
import { crowd, wallsWithGap, windowGains } from "./helpers/crowdFixture";
import {
  CAPACITY,
  HARVESTER_DEF,
  STATUE_DEF,
  TANK_DEF,
  cargoOf,
  makeEconomySim,
  order,
  runTicks,
  spawnAt,
} from "./helpers/economyFixture";

function expectEveryWindowEarns(
  count: number,
  speed: number,
  windows: number,
  walls = wallsWithGap([], 19),
): void {
  const gains = windowGains(crowd(count, speed, walls), windows);
  expect(gains.filter((gain) => gain <= 0)).toEqual([]);
}

describe("a crowd on a field five tiles from the refinery", () => {
  it.each([
    [4, 80, 5],
    [8, 80, 5],
    [8, 250, 4],
  ])(
    "%i harvesters at speed %i earn in every one of %i windows of 500 ticks",
    (count, speed, windows) => {
      expectEveryWindowEarns(count, speed, windows);
    },
  );
});

describe("a crowd that has to pass a one-tile gap in a wall", () => {
  it.each([
    [8, 80],
    [8, 250],
    [16, 80],
    [16, 250],
  ])("%i harvesters at speed %i earn in every window of 500 ticks", (count, speed) => {
    expectEveryWindowEarns(count, speed, 5, wallsWithGap([14], 19));
  });
});

describe("a crowd that has to pass a two-tile gap in a wall", () => {
  it.each([
    [16, 80],
    [16, 250],
  ])("%i harvesters at speed %i earn in every window of 500 ticks", (count, speed) => {
    expectEveryWindowEarns(count, speed, 5, wallsWithGap([14], 20));
  });
});

const FIELD = { x: 20, y: 20 };
const START = [10, 20] as const;
const FAR_ROW = 38;
const RICH = 10_000;
const TICKS = 600;
const OWN_SEAT = 0;

function ringOf(sim: Sim, radius: number, def: number): void {
  for (let dy = -radius; dy <= radius; dy++) {
    for (let dx = -radius; dx <= radius; dx++) {
      if (Math.max(Math.abs(dx), Math.abs(dy)) === radius) {
        spawnAt(sim, def, OWN_SEAT, [FIELD.x + dx, FIELD.y + dy]);
      }
    }
  }
}

function minedAfter(rings: readonly number[]): number {
  const sim = makeEconomySim({ size: 40 });
  sim.world.grid.setGlint(FIELD.x, FIELD.y, RICH);
  for (const radius of rings) ringOf(sim, radius, TANK_DEF);
  const harvester = spawnAt(sim, HARVESTER_DEF, OWN_SEAT, START);
  order(sim, [harvester], FIELD.x, FIELD.y);
  runTicks(sim, TICKS);
  return Math.max(cargoOf(sim, harvester), RICH - sim.world.grid.glint(FIELD.x, FIELD.y));
}

describe("a harvester with the real mover and a field closed in by idle friends", () => {
  it("mines through a closed ring of idle friends", () => {
    expect(minedAfter([2])).toBeGreaterThanOrEqual(CAPACITY);
  });

  it("mines through a ring two units deep", () => {
    expect(minedAfter([2, 3])).toBeGreaterThanOrEqual(CAPACITY);
  });

  it("chooses the far field when the ring is made of units that cannot move", () => {
    const sim = makeEconomySim({ size: 40 });
    sim.world.grid.setGlint(FIELD.x, FIELD.y, RICH);
    sim.world.grid.setGlint(START[0], FAR_ROW, RICH);
    ringOf(sim, 2, STATUE_DEF);
    const harvester = spawnAt(sim, HARVESTER_DEF, OWN_SEAT, START);
    order(sim, [harvester], START[0] + 1, START[1]);
    sim.step();
    const { destX, destY } = sim.world.store;
    expect([destX[harvester], destY[harvester]]).toEqual([START[0], FAR_ROW]);
  });
});
