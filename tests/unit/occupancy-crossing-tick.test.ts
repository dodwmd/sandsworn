import { afterEach, describe, expect, it, vi } from "vitest";
import { Occupancy, stepOrigin } from "../../src/sim/avoidance";
import { DeadlockBreaker } from "../../src/sim/deadlock";
import { ONE, toInt } from "../../src/sim/fixed";
import type { Sim } from "../../src/sim/tick";
import { NO_FLIERS } from "./support/noFliers";
import { FAST_DEF, SLOW_DEF, mixedSpeedSim, seededRandom, spawnUnit } from "./support/mixedSpeed";
import { assertNoSharedTiles, makeSim, order, tile, unit } from "./support/orderFixture";

const SIZE = 12;
const DENSE_SIZE = 16;
const DENSE_TICKS = 80;
const ROW = 5;
const REPRO_TICKS = 12;
const CROWD_SEEDS = Array.from({ length: 10 }, (_, index) => index + 1);
const CROWD_TICKS = 150;
const ORDER_EVERY = 4;
const CROWD_SIZE = 6;
const NO_STRUCTURES: never[] = [];

const build = Occupancy.from.bind(Occupancy);

const built: Occupancy[] = [];
let problems: string[] = [];

function bodyHolds(sim: Sim, id: number, x: number, y: number): boolean {
  const { store, paths } = sim.world;
  const standing = toInt(store.x[id]) === x && toInt(store.y[id]) === y;
  if (store.stepping[id] === 0) return standing;
  const target = paths.next(id);
  const origin = stepOrigin(sim.world, id);
  return (target.x === x && target.y === y) || (origin.x === x && origin.y === y);
}

function compareWithRebuild(sim: Sim, system: Occupancy, when: string): void {
  const rebuilt = build(sim.world, NO_STRUCTURES, NO_FLIERS);
  for (let y = 0; y < SIZE; y++) {
    for (let x = 0; x < SIZE; x++) {
      const at = `${when} (${String(x)},${String(y)})`;
      if (system.holdCount(x, y) !== rebuilt.holdCount(x, y)) problems.push(`count ${at}`);
      const owner = system.ownerAt(x, y);
      if (system.holdCount(x, y) > 0 && !bodyHolds(sim, owner, x, y)) problems.push(`owner ${at}`);
    }
  }
}

function watch(sim: Sim, system: Occupancy): void {
  const leave = system.leave.bind(system);
  const beginStep = system.beginStep.bind(system);
  system.leave = (...args) => {
    leave(...args);
    compareWithRebuild(sim, system, "after leave");
  };
  system.beginStep = (...args) => {
    beginStep(...args);
    compareWithRebuild(sim, system, "after beginStep");
  };
}

function checkAfterEveryUpdate(sim: Sim): void {
  vi.spyOn(DeadlockBreaker.prototype, "breakRing").mockImplementation(() => undefined);
  vi.spyOn(Occupancy, "from").mockImplementation((...args) => {
    const system = build(...args);
    watch(sim, system);
    built.push(system);
    return system;
  });
}

function stepChecked(sim: Sim): void {
  built.length = 0;
  sim.step();
  expect(built).toHaveLength(1);
  compareWithRebuild(sim, built[0], "end of tick");
  expect(problems).toEqual([]);
}

function holdAt(sim: Sim, x: number, y: number): void {
  order(sim, { type: "holdPosition", unitIds: [unit(sim, x, y)] });
}

function holdMixed(sim: Sim, x: number, y: number): void {
  order(sim, { type: "holdPosition", unitIds: [spawnUnit(sim, SLOW_DEF, x, y)] });
}

afterEach(() => {
  vi.restoreAllMocks();
  built.length = 0;
  problems = [];
});

describe("a crossing that starts and finishes in one tick", () => {
  it("keeps the mover's tile held until the friend has walked in", () => {
    const sim = makeSim(ONE, SIZE);
    for (let x = 0; x < SIZE; x++) {
      holdAt(sim, x, ROW - 1);
      if (x !== 1) holdAt(sim, x, ROW + 1);
    }
    holdAt(sim, 0, ROW);
    holdAt(sim, 1, ROW + 2);
    const mover = unit(sim, 1, ROW);
    const third = unit(sim, 1, ROW + 1);
    const friend = unit(sim, 2, ROW);
    sim.step();
    order(sim, { type: "move", unitIds: [mover], x: 8, y: ROW });
    order(sim, { type: "move", unitIds: [third], x: 1, y: ROW });
    for (let tick = 0; tick < REPRO_TICKS; tick++) {
      sim.step();
      assertNoSharedTiles(sim, [mover, third, friend]);
    }
  });
});

describe("a tile one body has left and another still holds", () => {
  it("is never named after the body that left, so no unit off the tile is shoved", () => {
    const sim = mixedSpeedSim(SIZE);
    const friend = spawnUnit(sim, SLOW_DEF, 2, ROW);
    const mover = spawnUnit(sim, FAST_DEF, 1, ROW);
    const third = spawnUnit(sim, SLOW_DEF, 2, ROW - 1);
    const open = new Set(["2,4", "2,6", "3,5"]);
    for (const y of [3, 4, 6, 7]) {
      for (let x = 0; x < SIZE; x++)
        if (!open.has(`${String(x)},${String(y)}`)) holdMixed(sim, x, y);
    }
    holdMixed(sim, 0, ROW);
    holdMixed(sim, 4, ROW);
    sim.step();
    order(sim, { type: "move", unitIds: [mover], x: 3, y: ROW });
    for (let tick = 0; tick < 11; tick++) sim.step();
    order(sim, { type: "move", unitIds: [third], x: 2, y: ROW + 1 });
    for (let tick = 0; tick < REPRO_TICKS * 4; tick++) sim.step();
    expect(tile(sim, mover)).toEqual([3, ROW]);
    expect(tile(sim, friend)).toEqual([1, ROW]);
  });
});

describe("occupancy during a tick", () => {
  it.each(CROWD_SEEDS)(
    "matches a rebuild count for count and names real holders after every update, crowd %i at one tile per tick",
    (seed) => {
      const random = seededRandom(seed);
      const sim = makeSim(ONE, SIZE);
      checkAfterEveryUpdate(sim);
      for (let x = 0; x < SIZE; x++) {
        holdAt(sim, x, ROW - 1);
        holdAt(sim, x, ROW + 1);
      }
      const ids = Array.from({ length: CROWD_SIZE }, (_, index) => unit(sim, 2 * index, ROW));
      for (let tick = 0; tick < CROWD_TICKS; tick++) {
        if (tick % ORDER_EVERY === 0) {
          const unitIds = [ids[Math.floor(random() * ids.length)]];
          order(sim, { type: "move", unitIds, x: Math.floor(random() * SIZE), y: ROW });
        }
        stepChecked(sim);
      }
    },
  );

  it.each(CROWD_SEEDS)(
    "does the same for infantry and scout buggies at shipped speeds, crowd %i",
    (seed) => {
      const random = seededRandom(seed);
      const sim = mixedSpeedSim(SIZE);
      checkAfterEveryUpdate(sim);
      for (let x = 0; x < SIZE; x++) {
        holdMixed(sim, x, ROW - 1);
        holdMixed(sim, x, ROW + 1);
      }
      const ids = Array.from({ length: CROWD_SIZE }, (_, index) =>
        spawnUnit(sim, index % 2 === 0 ? SLOW_DEF : FAST_DEF, 2 * index, ROW),
      );
      for (let tick = 0; tick < CROWD_TICKS; tick++) {
        if (tick % ORDER_EVERY === 0) {
          const unitIds = [ids[Math.floor(random() * ids.length)]];
          order(sim, { type: "move", unitIds, x: Math.floor(random() * SIZE), y: ROW });
        }
        stepChecked(sim);
      }
    },
  );
});

function holdersByTile(sim: Sim): Map<string, number[]> {
  const holders = new Map<string, number[]>();
  const add = (id: number, x: number, y: number): void => {
    const key = `${String(x)},${String(y)}`;
    holders.set(key, [...(holders.get(key) ?? []), id]);
  };
  for (const id of sim.world.store.alive()) {
    const { x, y } = sim.world.store;
    if (sim.world.store.stepping[id] === 0) add(id, toInt(x[id]), toInt(y[id]));
    else {
      const origin = stepOrigin(sim.world, id);
      const target = sim.world.paths.next(id);
      add(id, origin.x, origin.y);
      add(id, target.x, target.y);
    }
  }
  return holders;
}

function expectRebuildToMatchBodies(sim: Sim, system: Occupancy): void {
  const holders = holdersByTile(sim);
  for (let y = 0; y < DENSE_SIZE; y++) {
    for (let x = 0; x < DENSE_SIZE; x++) {
      const expected = holders.get(`${String(x)},${String(y)}`) ?? [];
      expect(system.holdCount(x, y)).toBe(expected.length);
      if (expected.length > 0) expect(expected).toContain(system.ownerAt(x, y));
    }
  }
}

describe("a tile held by more bodies than the inline slots", () => {
  it.each([6, 8, 12])(
    "%i units stacked on one tile are all counted every tick, ring rotation on",
    (pile) => {
      const sim = mixedSpeedSim(DENSE_SIZE);
      for (let x = 0; x < DENSE_SIZE; x++) {
        for (const y of [4, 5, 6, 8, 9, 10, 11]) holdMixed(sim, x, y);
      }
      const stacked = Array.from({ length: pile }, (_, index) =>
        spawnUnit(sim, index % 2 === 0 ? SLOW_DEF : FAST_DEF, 7, 7),
      );
      const random = seededRandom(pile);
      vi.spyOn(Occupancy, "from").mockImplementation((...args) => {
        const system = build(...args);
        expectRebuildToMatchBodies(sim, system);
        return system;
      });
      for (let tick = 0; tick < DENSE_TICKS; tick++) {
        const unitIds = [stacked[Math.floor(random() * stacked.length)]];
        order(sim, { type: "move", unitIds, x: Math.floor(random() * DENSE_SIZE), y: 7 });
        sim.step();
      }
    },
  );
});
