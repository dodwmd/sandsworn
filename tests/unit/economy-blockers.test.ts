import { describe, expect, it } from "vitest";
import { fromInt } from "../../src/sim/fixed";
import { hashWorld } from "../../src/sim/hash";
import { HarvestState } from "../../src/sim/harvestState";
import type { Sim } from "../../src/sim/tick";
import {
  CAPACITY,
  CREDITS_PER_UNIT,
  HARVESTER_DEF,
  REFINERY_DEF,
  TANK_DEF,
  cargoOf,
  harvestCommand,
  makeEconomySim,
  order,
  runTicks,
  spawnAt,
  stateOf,
  suppliesOf,
} from "./helpers/economyFixture";

type Tile = readonly [number, number];

const ENEMY = 1;

function field(sim: Sim, [x0, y0]: Tile, size: number, amount: number): Tile[] {
  const cells: Tile[] = [];
  for (let y = y0; y < y0 + size; y++) {
    for (let x = x0; x < x0 + size; x++) {
      sim.world.grid.setGlint(x, y, amount);
      cells.push([x, y]);
    }
  }
  return cells;
}

function glintIn(sim: Sim, cells: readonly Tile[]): number {
  return cells.reduce((sum, [x, y]) => sum + sim.world.grid.glint(x, y), 0);
}

describe("a ring tile closed in by parked units does not trap a harvester", () => {
  it("delivers by another ring tile while the nearest one is boxed in", () => {
    const sim = makeEconomySim({ harvesterSpeed: 200 });
    spawnAt(sim, REFINERY_DEF, 0, [10, 4]);
    for (const tile of [
      [13, 5],
      [14, 5],
      [12, 6],
      [14, 6],
      [12, 7],
      [13, 7],
      [14, 7],
    ] as const)
      spawnAt(sim, TANK_DEF, 0, tile);
    const harvester = spawnAt(sim, HARVESTER_DEF, 0, [16, 9]);
    sim.world.store.cargo[harvester] = CAPACITY;
    order(sim, [harvester], 0, 0);
    runTicks(sim, 600);
    expect(cargoOf(sim, harvester)).toBe(0);
    expect(suppliesOf(sim)).toBe(100 + CAPACITY * CREDITS_PER_UNIT);
  });

  function depleted(): { sim: Sim; ids: number[]; total: number } {
    const sim = makeEconomySim({ harvesterSpeed: 120, size: 40 });
    spawnAt(sim, REFINERY_DEF, 0, [18, 18]);
    const cells = [...field(sim, [3, 3], 2, 35), ...field(sim, [30, 30], 1, 27)];
    sim.world.grid.setGlint(30, 31, 27);
    const ids = Array.from({ length: 12 }, (_, i) =>
      spawnAt(sim, HARVESTER_DEF, 0, [2 + i * 3, 36]),
    );
    sim.submit(harvestCommand(ids, 4, 4), 0);
    return { sim, ids, total: glintIn(sim, cells) + 27 };
  }

  it("delivers every unit when the fields deplete and the idle ones park by the ring", () => {
    const { sim, ids, total } = depleted();
    runTicks(sim, 8000);
    expect(ids.filter((id) => cargoOf(sim, id) > 0)).toEqual([]);
    expect((suppliesOf(sim) - 100) / CREDITS_PER_UNIT).toBe(total);
  });

  it("replays to the same hash", () => {
    const first = depleted();
    const second = depleted();
    runTicks(first.sim, 3000);
    runTicks(second.sim, 3000);
    expect(hashWorld(second.sim.world)).toBe(hashWorld(first.sim.world));
  });
});

describe("a field closed in by parked units", () => {
  function tankWalled(
    speed: number,
    wallOwner: number,
  ): { sim: Sim; ids: number[]; near: Tile[]; far: Tile[] } {
    const sim = makeEconomySim({ harvesterSpeed: speed, size: 40 });
    spawnAt(sim, REFINERY_DEF, 0, [18, 18]);
    const near = field(sim, [24, 24], 2, 400);
    for (let x = 22; x <= 27; x++) {
      for (let y = 22; y <= 27; y++) {
        if (x === 22 || x === 27 || y === 22 || y === 27) spawnAt(sim, TANK_DEF, wallOwner, [x, y]);
      }
    }
    const far = field(sim, [3, 3], 4, 600);
    const ids = Array.from({ length: 10 }, (_, i) =>
      spawnAt(sim, HARVESTER_DEF, 0, [2 + i * 3, 32]),
    );
    sim.submit(harvestCommand(ids, 24, 24), 0);
    return { sim, ids, near, far };
  }

  it.each([80, 250])(
    "at speed %i enemy units close the near field, the far field is mined and nobody waits for it",
    (speed) => {
      const { sim, ids, near, far } = tankWalled(speed, ENEMY);
      runTicks(sim, 2000);
      expect(glintIn(sim, near)).toBe(1600);
      expect(glintIn(sim, far)).toBeLessThan(9600);
      expect(suppliesOf(sim)).toBeGreaterThan(100);
      const waiting = ids.filter((id) => stateOf(sim, id) === HarvestState.WaitingForCell);
      expect(waiting).toEqual([]);
    },
  );

  it.each([80, 250])(
    "at speed %i the near field ringed by idle friendly units is mined",
    (speed) => {
      const { sim, near } = tankWalled(speed, 0);
      runTicks(sim, 2000);
      expect(glintIn(sim, near)).toBeLessThan(1600);
      expect(suppliesOf(sim)).toBeGreaterThan(100);
    },
  );
});

describe("waiting is served as soon as a way opens", () => {
  it("a harvester boxed in by parked units goes the moment one of them leaves", () => {
    const sim = makeEconomySim({ harvesterSpeed: 200 });
    spawnAt(sim, REFINERY_DEF, 0, [10, 4]);
    const harvester = spawnAt(sim, HARVESTER_DEF, 0, [3, 14]);
    const boxers = (
      [
        [2, 13],
        [3, 13],
        [4, 13],
        [2, 14],
        [4, 14],
        [2, 15],
        [3, 15],
        [4, 15],
      ] as const
    ).map((tile) => spawnAt(sim, TANK_DEF, 0, tile));
    sim.world.store.cargo[harvester] = CAPACITY;
    order(sim, [harvester], 0, 0);
    runTicks(sim, 200);
    expect(stateOf(sim, harvester)).toBe(HarvestState.Waiting);
    sim.world.store.x[boxers[1]] = fromInt(20);
    sim.world.store.y[boxers[1]] = fromInt(20);
    runTicks(sim, 600);
    expect(cargoOf(sim, harvester)).toBe(0);
  });

  it("a harvester waiting with cargo never walks back to a field", () => {
    const sim = makeEconomySim({ harvesterSpeed: 200 });
    spawnAt(sim, REFINERY_DEF, 0, [10, 4]);
    for (const tile of [
      [9, 3],
      [10, 3],
      [11, 3],
      [12, 3],
      [9, 4],
      [9, 5],
      [13, 4],
      [13, 5],
      [13, 3],
      [13, 6],
      [9, 6],
      [10, 6],
      [11, 6],
      [12, 6],
    ] as const)
      spawnAt(sim, TANK_DEF, 0, tile);
    sim.world.grid.setGlint(3, 12, 100);
    const harvester = spawnAt(sim, HARVESTER_DEF, 0, [3, 4]);
    sim.world.store.cargo[harvester] = CAPACITY;
    order(sim, [harvester], 3, 12);
    for (let tick = 0; tick < 100; tick++) {
      sim.step();
      expect(stateOf(sim, harvester)).not.toBe(HarvestState.ToGlint);
      expect(stateOf(sim, harvester)).not.toBe(HarvestState.WaitingForCell);
    }
  });
});
