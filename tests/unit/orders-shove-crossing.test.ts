import { describe, expect, it } from "vitest";
import { fromInt } from "../../src/sim/fixed";
import { Stepping } from "../../src/sim/orderState";
import type { Sim } from "../../src/sim/tick";
import { assertNoSharedTiles, order, tile } from "./support/orderFixture";
import {
  FAST_DEF,
  SLOW_DEF,
  SLOW_SPEED,
  mixedSpeedSim,
  seededRandom,
  sharedTile,
  spawnUnit,
} from "./support/mixedSpeed";

const SIZE = 10;
const ROW = 5;
const TICKS = 400;
const ORDER_EVERY = 5;
const MOVE_SHARE = 0.6;
const HOLD_SHARE = 0.8;
const PINNED_SEEDS = [13, 30, 116, 192, 194, 261];
const SAMPLED_SEEDS = Array.from({ length: 12 }, (_, index) => index + 1);

function corridor(): Sim {
  const sim = mixedSpeedSim(SIZE);
  for (const row of [ROW - 1, ROW + 1]) {
    for (let x = 0; x < SIZE; x++) {
      order(sim, { type: "holdPosition", unitIds: [spawnUnit(sim, SLOW_DEF, x, row)] });
    }
  }
  return sim;
}

function crowdInCorridor(sim: Sim, random: () => number): number[] {
  const count = 4 + Math.floor(random() * 4);
  const columns = Array.from({ length: SIZE }, (_, column) => column)
    .sort(() => random() - 0.5)
    .slice(0, count)
    .sort((first, second) => first - second);
  return columns.map((x) => spawnUnit(sim, random() < 0.5 ? FAST_DEF : SLOW_DEF, x, ROW));
}

function giveRandomOrder(sim: Sim, ids: readonly number[], random: () => number): void {
  const unitIds = [ids[Math.floor(random() * ids.length)]];
  const kind = random();
  if (kind < MOVE_SHARE) {
    order(sim, { type: "move", unitIds, x: Math.floor(random() * SIZE), y: ROW });
  } else if (kind < HOLD_SHARE) order(sim, { type: "holdPosition", unitIds });
  else order(sim, { type: "stop", unitIds });
}

function firstTickWithSharedTile(seed: number): string | null {
  const random = seededRandom(seed);
  const sim = corridor();
  const ids = crowdInCorridor(sim, random);
  for (let tick = 0; tick < TICKS; tick++) {
    if (tick % ORDER_EVERY === 0) giveRandomOrder(sim, ids, random);
    sim.step();
    const pair = sharedTile(sim, ids);
    if (pair) return `tick ${String(tick)}: units ${pair.join(" and ")}`;
  }
  return null;
}

describe("a shove crossing never leaves two units on one tile", () => {
  it.each(PINNED_SEEDS)(
    "pinned crowd %i, infantry and scout-buggies with random orders",
    (seed) => {
      expect(firstTickWithSharedTile(seed)).toBeNull();
    },
  );

  it.each(SAMPLED_SEEDS)("sampled crowd %i", (seed) => {
    expect(firstTickWithSharedTile(seed)).toBeNull();
  });
});

function pocketCorridor(): Sim {
  const sim = mixedSpeedSim(SIZE);
  for (let y = 0; y < SIZE; y++) {
    for (let x = 0; x < SIZE; x++) {
      if (y === ROW || (x === 2 && y === ROW + 1)) continue;
      order(sim, { type: "holdPosition", unitIds: [spawnUnit(sim, SLOW_DEF, x, y)] });
    }
  }
  return sim;
}

function isAboutToArrive(sim: Sim, id: number): boolean {
  const { stepping, x } = sim.world.store;
  return stepping[id] === Stepping.Moving && x[id] <= fromInt(1) + SLOW_SPEED;
}

describe("a crossing with a fast mover", () => {
  it("does not let a third unit walk onto the mover's tile when the slower friend arrives behind it", () => {
    const sim = pocketCorridor();
    const mover = spawnUnit(sim, FAST_DEF, 1, ROW);
    const friend = spawnUnit(sim, SLOW_DEF, 2, ROW);
    const guard = spawnUnit(sim, SLOW_DEF, 3, ROW);
    const third = spawnUnit(sim, SLOW_DEF, 2, ROW + 1);
    order(sim, { type: "move", unitIds: [mover], x: 8, y: ROW });
    sim.step();
    order(sim, { type: "holdPosition", unitIds: [guard] });
    let stacked = 0;
    for (let tick = 0; tick < TICKS; tick++) {
      if (isAboutToArrive(sim, friend))
        order(sim, { type: "move", unitIds: [third], x: 2, y: ROW });
      sim.step();
      if (sharedTile(sim, [mover, friend, guard, third])) stacked++;
    }
    expect(stacked).toBe(0);
  });

  it("lets a friend finish the crossing before an order it gets mid-step takes over", () => {
    const sim = corridor();
    const mover = spawnUnit(sim, FAST_DEF, 1, ROW);
    const friend = spawnUnit(sim, SLOW_DEF, 2, ROW);
    order(sim, { type: "move", unitIds: [mover], x: 8, y: ROW });
    sim.step();
    order(sim, { type: "move", unitIds: [friend], x: 0, y: ROW });
    for (let tick = 0; tick < TICKS; tick++) {
      sim.step();
      assertNoSharedTiles(sim, [mover, friend]);
    }
    expect(tile(sim, friend)).toEqual([0, ROW]);
    expect(tile(sim, mover)).toEqual([8, ROW]);
  });
});
