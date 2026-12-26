import { describe, expect, it } from "vitest";
import { fromInt } from "../../src/sim/fixed";
import { hashWorld } from "../../src/sim/hash";
import { PATIENCE_TICKS, POLL_TICKS } from "../../src/sim/harvestGiveUp";
import { HarvestState } from "../../src/sim/harvestState";
import type { Sim } from "../../src/sim/tick";
import { despawnEntity } from "../../src/sim/world";
import {
  CAPACITY,
  CREDITS_PER_UNIT,
  HARVESTER_DEF,
  REFINERY_DEF,
  TANK_DEF,
  TURRET_DEF,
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

const START_SUPPLIES = 100;
const RING: Tile[] = [9, 10, 11, 12, 13].flatMap((x) =>
  [3, 4, 5, 6].filter((y) => !(x >= 10 && x < 13 && y >= 4 && y < 6)).map((y): Tile => [x, y]),
);

function totalCargo(sim: Sim, ids: readonly number[]): number {
  return ids.reduce((sum, id) => sum + cargoOf(sim, id), 0);
}

function glintLeft(sim: Sim, fields: readonly Tile[]): number {
  return fields.reduce((sum, [x, y]) => sum + sim.world.grid.glint(x, y), 0);
}

function expectConserved(
  sim: Sim,
  ids: readonly number[],
  fields: readonly Tile[],
  initial: number,
): void {
  const delivered = (suppliesOf(sim) - START_SUPPLIES) / CREDITS_PER_UNIT;
  expect(initial - glintLeft(sim, fields)).toBe(delivered + totalCargo(sim, ids));
}

function idleWithCargo(sim: Sim, ids: readonly number[]): number[] {
  return ids.filter((id) => stateOf(sim, id) === HarvestState.Idle && cargoOf(sim, id) > 0);
}

function retriesUsed(sim: Sim, id: number): number {
  return sim.world.store.retries[id];
}

function moveTo(sim: Sim, id: number, [x, y]: Tile): void {
  sim.world.store.x[id] = fromInt(x);
  sim.world.store.y[id] = fromInt(y);
}

describe("a harvester whose dock tile is taken re-picks another ring tile", () => {
  it("delivers its cargo although another unit stands on its chosen tile", () => {
    const sim = makeEconomySim({ harvesterSpeed: 200 });
    spawnAt(sim, REFINERY_DEF, 0, [10, 4]);
    const harvester = spawnAt(sim, HARVESTER_DEF, 0, [2, 2]);
    sim.world.store.cargo[harvester] = CAPACITY;
    order(sim, [harvester], 0, 0);
    sim.step();
    const chosen: Tile = [sim.world.store.destX[harvester], sim.world.store.destY[harvester]];
    moveTo(sim, spawnAt(sim, TANK_DEF, 0, [20, 20]), chosen);
    runTicks(sim, 400);
    expect(cargoOf(sim, harvester)).toBe(0);
    expect(suppliesOf(sim)).toBe(START_SUPPLIES + CAPACITY * CREDITS_PER_UNIT);
  });

  it("counts the re-pick as one retry while it travels to the new tile", () => {
    const sim = makeEconomySim({ harvesterSpeed: 200 });
    spawnAt(sim, REFINERY_DEF, 0, [10, 4]);
    const harvester = spawnAt(sim, HARVESTER_DEF, 0, [2, 2]);
    sim.world.store.cargo[harvester] = CAPACITY;
    order(sim, [harvester], 0, 0);
    sim.step();
    const chosen: Tile = [sim.world.store.destX[harvester], sim.world.store.destY[harvester]];
    moveTo(sim, spawnAt(sim, TANK_DEF, 0, [20, 20]), chosen);
    while (retriesUsed(sim, harvester) === 0 && sim.world.tick < 400) sim.step();
    expect(retriesUsed(sim, harvester)).toBe(1);
    runTicks(sim, 3);
    expect(stateOf(sim, harvester)).toBe(HarvestState.ToRefinery);
    expect(retriesUsed(sim, harvester)).toBe(1);
  });

  it("delivers after the field is depleted and harvesters are parked on the ring", () => {
    const sim = makeEconomySim({ harvesterSpeed: 200 });
    spawnAt(sim, REFINERY_DEF, 0, [10, 4]);
    const ringTop: Tile[] = [
      [9, 3],
      [10, 3],
      [11, 3],
      [12, 3],
    ];
    const parked = ringTop.map((tile) => spawnAt(sim, HARVESTER_DEF, 0, tile));
    const loaded = spawnAt(sim, HARVESTER_DEF, 0, [2, 2]);
    sim.world.store.cargo[loaded] = CAPACITY;
    order(sim, [loaded], 0, 0);
    sim.step();
    moveTo(sim, parked[0], [sim.world.store.destX[loaded], sim.world.store.destY[loaded]]);
    runTicks(sim, 500);
    expect(cargoOf(sim, loaded)).toBe(0);
    expect(suppliesOf(sim)).toBe(START_SUPPLIES + CAPACITY * CREDITS_PER_UNIT);
  });

  it("waits on the spot while every ring tile is held, keeping its cargo and its budget", () => {
    const sim = makeEconomySim({ harvesterSpeed: 200 });
    spawnAt(sim, REFINERY_DEF, 0, [10, 4]);
    for (const tile of RING) spawnAt(sim, TANK_DEF, 0, tile);
    const harvester = spawnAt(sim, HARVESTER_DEF, 0, [2, 2]);
    sim.world.store.cargo[harvester] = CAPACITY;
    order(sim, [harvester], 0, 0);
    runTicks(sim, 600);
    expect(stateOf(sim, harvester)).toBe(HarvestState.Waiting);
    expect(cargoOf(sim, harvester)).toBe(CAPACITY);
    expect(retriesUsed(sim, harvester)).toBe(0);
  });

  it("goes idle exactly when its patience is spent", () => {
    const sim = makeEconomySim({ harvesterSpeed: 200 });
    spawnAt(sim, REFINERY_DEF, 0, [10, 4]);
    for (const tile of RING) spawnAt(sim, TANK_DEF, 0, tile);
    const harvester = spawnAt(sim, HARVESTER_DEF, 0, [2, 2]);
    sim.world.store.cargo[harvester] = CAPACITY;
    order(sim, [harvester], 0, 0);
    sim.step();
    expect(stateOf(sim, harvester)).toBe(HarvestState.Waiting);
    runTicks(sim, PATIENCE_TICKS - 2);
    expect(stateOf(sim, harvester)).toBe(HarvestState.Waiting);
    sim.step();
    expect(stateOf(sim, harvester)).toBe(HarvestState.Idle);
    expect(cargoOf(sim, harvester)).toBe(CAPACITY);
  });

  it("delivers once the blocking units leave while it waits", () => {
    const sim = makeEconomySim({ harvesterSpeed: 200 });
    spawnAt(sim, REFINERY_DEF, 0, [10, 4]);
    const tanks = RING.map((tile) => spawnAt(sim, TANK_DEF, 0, tile));
    const harvester = spawnAt(sim, HARVESTER_DEF, 0, [2, 2]);
    sim.world.store.cargo[harvester] = CAPACITY;
    order(sim, [harvester], 0, 0);
    runTicks(sim, 300);
    for (const tank of tanks) despawnEntity(sim.world, tank);
    runTicks(sim, 400);
    expect(cargoOf(sim, harvester)).toBe(0);
    expect(suppliesOf(sim)).toBe(START_SUPPLIES + CAPACITY * CREDITS_PER_UNIT);
  });

  it("looks for a free tile only every poll interval while it waits", () => {
    const sim = makeEconomySim({ harvesterSpeed: 200 });
    spawnAt(sim, REFINERY_DEF, 0, [10, 4]);
    const tanks = RING.map((tile) => spawnAt(sim, TANK_DEF, 0, tile));
    const harvester = spawnAt(sim, HARVESTER_DEF, 0, [2, 2]);
    sim.world.store.cargo[harvester] = CAPACITY;
    order(sim, [harvester], 0, 0);
    sim.step();
    sim.world.store.timer[harvester] = 3 * POLL_TICKS + 5;
    despawnEntity(sim.world, tanks[0]);
    runTicks(sim, 4);
    expect(stateOf(sim, harvester)).toBe(HarvestState.Waiting);
    sim.world.store.timer[harvester] = POLL_TICKS + 1;
    sim.step();
    expect(stateOf(sim, harvester)).toBe(HarvestState.ToRefinery);
  });
});

describe("the crowd scenarios keep delivering", () => {
  const FIELDS: Tile[] = [
    [2, 10],
    [21, 10],
    [11, 2],
    [11, 21],
    [2, 2],
    [21, 21],
  ];

  function slowSix(): { sim: Sim; ids: number[] } {
    const sim = makeEconomySim({ harvesterSpeed: 200 });
    spawnAt(sim, REFINERY_DEF, 0, [10, 10]);
    for (const [x, y] of FIELDS) sim.world.grid.setGlint(x, y, 200);
    const ids = FIELDS.map((tile) => {
      const id = spawnAt(sim, HARVESTER_DEF, 0, tile);
      sim.submit(harvestCommand([id], tile[0], tile[1]), 0);
      return id;
    });
    return { sim, ids };
  }

  it("six slow harvesters on one refinery deliver all 1200 units", () => {
    const { sim, ids } = slowSix();
    runTicks(sim, 4000);
    expect(suppliesOf(sim)).toBe(START_SUPPLIES + 1200 * CREDITS_PER_UNIT);
    expect(idleWithCargo(sim, ids)).toEqual([]);
    expectConserved(sim, ids, FIELDS, 1200);
  });

  it("six slow harvesters replay to the same world hash", () => {
    const first = slowSix();
    const second = slowSix();
    runTicks(first.sim, 4000);
    runTicks(second.sim, 4000);
    expect(hashWorld(second.sim.world)).toBe(hashWorld(first.sim.world));
  });

  const NORTH: Tile[] = [[3, 3]];
  const SOUTH: Tile[] = [[20, 20]];

  function crowd(): { sim: Sim; ids: number[] } {
    const sim = makeEconomySim({ harvesterSpeed: 250 });
    spawnAt(sim, REFINERY_DEF, 0, [10, 10]);
    const tanks: Tile[] = [
      [9, 9],
      [11, 9],
      [13, 10],
      [9, 12],
      [12, 12],
      [8, 8],
      [14, 12],
      [10, 13],
    ];
    for (const tile of tanks) spawnAt(sim, TANK_DEF, 0, tile);
    sim.world.grid.setGlint(3, 3, 3000);
    sim.world.grid.setGlint(20, 20, 3000);
    const starts: Tile[] = [
      [2, 2],
      [4, 2],
      [2, 4],
      [4, 4],
      [19, 19],
      [21, 19],
      [19, 21],
      [21, 21],
    ];
    const ids = starts.map((tile) => spawnAt(sim, HARVESTER_DEF, 0, tile));
    sim.submit(harvestCommand(ids.slice(0, 4), 3, 3), 0);
    sim.submit(harvestCommand(ids.slice(4), 20, 20), 0);
    return { sim, ids };
  }

  it("eight harvesters and eight tanks at speed 250 leave nobody idle with cargo", () => {
    const { sim, ids } = crowd();
    runTicks(sim, 3000);
    expect(idleWithCargo(sim, ids)).toEqual([]);
    expectConserved(sim, ids, [...NORTH, ...SOUTH], 6000);
  });

  it("the speed 250 crowd replays to the same world hash", () => {
    const first = crowd();
    const second = crowd();
    runTicks(first.sim, 3000);
    runTicks(second.sim, 3000);
    expect(hashWorld(second.sim.world)).toBe(hashWorld(first.sim.world));
  });
});

describe("a harvester whose glint cell is unreachable tries another field", () => {
  const WALL: Tile[] = [
    [5, 4],
    [7, 4],
    [4, 6],
    [7, 6],
    [5, 7],
  ];

  it("mines the reachable field and leaves the walled one alone", () => {
    const sim = makeEconomySim({ harvesterSpeed: 200 });
    for (const tile of WALL) spawnAt(sim, TURRET_DEF, 0, tile);
    sim.world.grid.setGlint(6, 6, 500);
    sim.world.grid.setGlint(16, 6, 500);
    const harvester = spawnAt(sim, HARVESTER_DEF, 0, [2, 6]);
    sim.submit(harvestCommand([harvester], 6, 6), 0);
    runTicks(sim, 300);
    expect(sim.world.grid.glint(6, 6)).toBe(500);
    expect(sim.world.grid.glint(16, 6)).toBeLessThan(500);
  });
  const FAR_WALL: Tile[] = [
    [5, 14],
    [7, 14],
    [4, 16],
    [7, 16],
    [5, 17],
  ];

  function twoWalledFields(): { sim: Sim; harvester: number } {
    const sim = makeEconomySim({ harvesterSpeed: 200 });
    for (const tile of [...WALL, ...FAR_WALL]) spawnAt(sim, TURRET_DEF, 0, tile);
    sim.world.grid.setGlint(6, 6, 500);
    sim.world.grid.setGlint(6, 16, 500);
    const harvester = spawnAt(sim, HARVESTER_DEF, 0, [2, 10]);
    sim.submit(harvestCommand([harvester], 6, 6), 0);
    return { sim, harvester };
  }

  it("tries each unreachable field once and idles when none is left", () => {
    const { sim, harvester } = twoWalledFields();
    const targets: string[] = [];
    for (let tick = 0; tick < 1500; tick++) {
      sim.step();
      const { destX, destY } = sim.world.store;
      const target = `${destX[harvester]},${destY[harvester]}`;
      if (targets.at(-1) !== target) targets.push(target);
    }
    expect(targets).toEqual(["6,6", "6,16"]);
    expect(stateOf(sim, harvester)).toBe(HarvestState.Idle);
  });

  it("takes partial cargo home when the only field is unreachable", () => {
    const sim = makeEconomySim({ harvesterSpeed: 200 });
    for (const tile of WALL) spawnAt(sim, TURRET_DEF, 0, tile);
    spawnAt(sim, REFINERY_DEF, 0, [14, 10]);
    sim.world.grid.setGlint(6, 6, 500);
    const harvester = spawnAt(sim, HARVESTER_DEF, 0, [2, 6]);
    sim.world.store.cargo[harvester] = 5;
    sim.submit(harvestCommand([harvester], 6, 6), 0);
    runTicks(sim, 600);
    expect(suppliesOf(sim)).toBe(START_SUPPLIES + 5 * CREDITS_PER_UNIT);
  });
  it("idles without walking home when it carries nothing and the only field is unreachable", () => {
    const sim = makeEconomySim({ harvesterSpeed: 200 });
    for (const tile of WALL) spawnAt(sim, TURRET_DEF, 0, tile);
    spawnAt(sim, REFINERY_DEF, 0, [14, 10]);
    sim.world.grid.setGlint(6, 6, 500);
    const harvester = spawnAt(sim, HARVESTER_DEF, 0, [2, 6]);
    sim.submit(harvestCommand([harvester], 6, 6), 0);
    runTicks(sim, 600);
    expect(stateOf(sim, harvester)).toBe(HarvestState.Idle);
    expect(suppliesOf(sim)).toBe(START_SUPPLIES);
  });
});
