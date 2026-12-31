import { afterEach, describe, expect, it, vi } from "vitest";
import { Occupancy } from "../../src/sim/avoidance";
import { ONE } from "../../src/sim/fixed";
import type { Sim } from "../../src/sim/tick";
import { NO_FLIERS } from "./support/noFliers";
import { seededRandom } from "./support/mixedSpeed";
import { assertNoSharedTiles, makeSim, order, unit } from "./support/orderFixture";

const SIZE = 12;
const ROW = 5;
const PROBE = -2;
const REPRO_TICKS = 12;
const CROWD_SEEDS = Array.from({ length: 10 }, (_, index) => index + 1);
const CROWD_TICKS = 150;
const ORDER_EVERY = 4;
const CROWD_SIZE = 6;
const NO_STRUCTURES: never[] = [];

let lastBuilt: Occupancy | null = null;
const build = Occupancy.from.bind(Occupancy);

function recordOccupancy(): void {
  vi.spyOn(Occupancy, "from").mockImplementation((...args) => {
    lastBuilt = build(...args);
    return lastBuilt;
  });
}

function holdAt(sim: Sim, x: number, y: number): void {
  order(sim, { type: "holdPosition", unitIds: [unit(sim, x, y)] });
}

function tilesFreedWhileHeld(sim: Sim): string[] {
  const rebuilt = Occupancy.from(sim.world, NO_STRUCTURES, NO_FLIERS);
  const drift: string[] = [];
  for (let y = 0; y < SIZE; y++) {
    for (let x = 0; x < SIZE; x++) {
      const freeNow = lastBuilt?.isFreeFor(PROBE, x, y) ?? false;
      if (freeNow && !rebuilt.isFreeFor(PROBE, x, y)) drift.push(`${String(x)},${String(y)}`);
    }
  }
  return drift;
}

afterEach(() => {
  vi.restoreAllMocks();
  lastBuilt = null;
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

describe("occupancy during a tick", () => {
  it.each(CROWD_SEEDS)(
    "never frees a tile a rebuild still holds, crowd %i at one tile per tick",
    (seed) => {
      recordOccupancy();
      const random = seededRandom(seed);
      const sim = makeSim(ONE, SIZE);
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
        sim.step();
        expect(tilesFreedWhileHeld(sim)).toEqual([]);
      }
    },
  );
});
