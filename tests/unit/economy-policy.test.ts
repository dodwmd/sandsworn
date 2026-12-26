import { describe, expect, it } from "vitest";
import { PATIENCE_TICKS } from "../../src/sim/harvestGiveUp";
import { HarvestState } from "../../src/sim/harvestState";
import { fromInt } from "../../src/sim/fixed";
import { Order } from "../../src/sim/orderState";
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

function idleWithCargo(sim: Sim, ids: readonly number[]): number[] {
  return ids.filter((id) => stateOf(sim, id) === HarvestState.Idle && cargoOf(sim, id) > 0);
}

function cargoIn(sim: Sim, ids: readonly number[]): number {
  return ids.reduce((sum, id) => sum + cargoOf(sim, id), 0);
}

function expectConserved(sim: Sim, ids: readonly number[], cells: readonly Tile[], initial: number) {
  const delivered = (suppliesOf(sim) - 100) / CREDITS_PER_UNIT;
  expect(initial - glintIn(sim, cells)).toBe(delivered + cargoIn(sim, ids));
}

function harvesters(sim: Sim, count: number): number[] {
  return Array.from({ length: count }, (_, i) =>
    spawnAt(sim, HARVESTER_DEF, 0, [2 + (i % 10) * 3, 32 + Math.floor(i / 10)]),
  );
}

const RING_CORNERS: Tile[] = [
  [17, 17],
  [21, 17],
  [17, 20],
  [21, 20],
];

const OUTER_TANKS: Tile[] = [
  [16, 18],
  [22, 19],
  [19, 16],
  [19, 21],
  [15, 15],
  [24, 17],
  [14, 20],
  [20, 23],
];

describe("a contested refinery ring is a temporary state", () => {
  function contested(count: number, speed: number, tanks: readonly Tile[]) {
    const sim = makeEconomySim({ harvesterSpeed: speed, size: 40 });
    spawnAt(sim, REFINERY_DEF, 0, [18, 18]);
    const cells = field(sim, [3, 3], 4, 600);
    for (const tile of tanks) spawnAt(sim, TANK_DEF, 0, tile);
    const ids = harvesters(sim, count);
    sim.submit(harvestCommand(ids, 4, 4), 0);
    return { sim, ids, cells };
  }

  it("20 harvesters at speed 80 and 4 tanks on the ring leave nobody idle with cargo", () => {
    const { sim, ids, cells } = contested(20, 80, RING_CORNERS);
    runTicks(sim, 6000);
    expect(idleWithCargo(sim, ids)).toEqual([]);
    expectConserved(sim, ids, cells, 9600);
  });

  it("20 harvesters at speed 80 deliver steadily with tanks on the ring", () => {
    const { sim, ids } = contested(20, 80, RING_CORNERS);
    runTicks(sim, 3000);
    const midway = suppliesOf(sim);
    runTicks(sim, 3000);
    expect(suppliesOf(sim)).toBeGreaterThan(midway);
    expect(idleWithCargo(sim, ids)).toEqual([]);
  });

  it("30 harvesters at speed 250 and 12 tanks keep delivering", () => {
    const { sim, ids, cells } = contested(30, 250, [...RING_CORNERS, ...OUTER_TANKS]);
    runTicks(sim, 3000);
    expect(idleWithCargo(sim, ids)).toEqual([]);
    expectConserved(sim, ids, cells, 9600);
  });
});

describe("a walled multi-cell field does not burn the retry budget", () => {
  const WALL_ORIGINS: Tile[] = [
    [21, 21],
    [23, 21],
    [25, 21],
    [21, 23],
    [25, 23],
    [21, 25],
    [23, 25],
    [25, 25],
  ];

  function walledAndFar(speed: number, count: number) {
    const sim = makeEconomySim({ harvesterSpeed: speed, size: 40 });
    spawnAt(sim, REFINERY_DEF, 0, [18, 18]);
    for (const tile of WALL_ORIGINS) spawnAt(sim, TURRET_DEF, 0, tile);
    const walled = field(sim, [23, 23], 2, 400);
    const far = field(sim, [3, 3], 4, 600);
    const ids = harvesters(sim, count);
    sim.submit(harvestCommand(ids, 23, 23), 0);
    return { sim, ids, walled, far };
  }

  it.each([80, 250])("at speed %i mines the reachable field and leaves the walled one", (speed) => {
    const { sim, ids, walled, far } = walledAndFar(speed, 12);
    runTicks(sim, 3000);
    expect(glintIn(sim, walled)).toBe(1600);
    expect(glintIn(sim, far)).toBeLessThan(9600);
    expect(suppliesOf(sim)).toBeGreaterThan(100);
    expect(idleWithCargo(sim, ids)).toEqual([]);
    expectConserved(sim, ids, [...walled, ...far], 11200);
  });

  it.each([80, 250])("at speed %i no harvester ends idle while the far field has glint", (speed) => {
    const { sim, ids } = walledAndFar(speed, 12);
    runTicks(sim, 3000);
    expect(ids.filter((id) => stateOf(sim, id) === HarvestState.Idle)).toEqual([]);
  });

  it("skips two walled fields before reaching the far one", () => {
    const sim = makeEconomySim({ harvesterSpeed: 200, size: 40 });
    const wall = (x: number, y: number): void => {
      for (const [dx, dy] of [
        [-1, -2],
        [1, -2],
        [-2, 0],
        [1, 0],
        [-1, 1],
      ])
        spawnAt(sim, TURRET_DEF, 0, [x + dx, y + dy]);
    };
    wall(6, 6);
    wall(6, 16);
    const near = field(sim, [6, 6], 1, 500);
    const mid = field(sim, [6, 16], 1, 500);
    const reachable = field(sim, [30, 30], 1, 500);
    const harvester = spawnAt(sim, HARVESTER_DEF, 0, [2, 10]);
    sim.submit(harvestCommand([harvester], 6, 6), 0);
    runTicks(sim, 600);
    expect(glintIn(sim, [...near, ...mid])).toBe(1000);
    expect(glintIn(sim, reachable)).toBeLessThan(500);
  });

  it("stops after the retry budget when four separate fields are walled", () => {
    const sim = makeEconomySim({ harvesterSpeed: 200, size: 60 });
    const rows = [6, 16, 26, 36, 46];
    for (const y of rows) {
      for (const [dx, dy] of [
        [-1, -2],
        [1, -2],
        [-2, 0],
        [1, 0],
        [-1, 1],
      ])
        spawnAt(sim, TURRET_DEF, 0, [6 + dx, y + dy]);
      sim.world.grid.setGlint(6, y, 500);
    }
    const harvester = spawnAt(sim, HARVESTER_DEF, 0, [2, 10]);
    sim.submit(harvestCommand([harvester], 6, 6), 0);
    const targets: string[] = [];
    for (let tick = 0; tick < 3000; tick++) {
      sim.step();
      const target = `${sim.world.store.destY[harvester]}`;
      if (targets.at(-1) !== target) targets.push(target);
    }
    expect(targets).toHaveLength(4);
    expect(stateOf(sim, harvester)).toBe(HarvestState.Idle);
  });
});

describe("retargeting searches from the harvester, not from the failed cell", () => {
  it("picks the field nearest to the harvester", () => {
    const sim = makeEconomySim({ movement: false });
    sim.world.grid.setGlint(20, 20, 100);
    sim.world.grid.setGlint(3, 10, 100);
    sim.world.grid.setGlint(18, 20, 100);
    const harvester = spawnAt(sim, HARVESTER_DEF, 0, [2, 2]);
    sim.submit(harvestCommand([harvester], 20, 20), 0);
    sim.step();
    sim.world.store.order[harvester] = Order.Idle;
    sim.step();
    expect([sim.world.store.destX[harvester], sim.world.store.destY[harvester]]).toEqual([3, 10]);
  });

  it("excludes diagonal neighbours of the failed cell", () => {
    const sim = makeEconomySim({ movement: false });
    sim.world.grid.setGlint(20, 20, 100);
    sim.world.grid.setGlint(21, 21, 100);
    sim.world.grid.setGlint(22, 22, 100);
    sim.world.grid.setGlint(3, 21, 100);
    const harvester = spawnAt(sim, HARVESTER_DEF, 0, [20, 18]);
    sim.submit(harvestCommand([harvester], 20, 20), 0);
    sim.step();
    sim.world.store.order[harvester] = Order.Idle;
    sim.step();
    expect([sim.world.store.destX[harvester], sim.world.store.destY[harvester]]).toEqual([3, 21]);
  });
});

describe("the retry budget restarts at every new leg", () => {
  function started(cargo = 0): { sim: Sim; harvester: number; refinery: number } {
    const sim = makeEconomySim({ movement: false });
    sim.world.grid.setGlint(6, 2, 100);
    sim.world.grid.setGlint(12, 12, 100);
    const refinery = spawnAt(sim, REFINERY_DEF, 0, [10, 2]);
    const harvester = spawnAt(sim, HARVESTER_DEF, 0, [2, 2]);
    sim.world.store.cargo[harvester] = cargo;
    order(sim, [harvester]);
    sim.step();
    return { sim, harvester, refinery };
  }

  it("counts one retry per failed target", () => {
    const { sim, harvester } = started();
    sim.world.store.order[harvester] = Order.Idle;
    sim.step();
    expect(sim.world.store.retries[harvester]).toBe(1);
    expect(stateOf(sim, harvester)).toBe(HarvestState.ToGlint);
  });

  it("restarts after the linked refinery is lost", () => {
    const { sim, harvester } = started(CAPACITY);
    const spare = spawnAt(sim, REFINERY_DEF, 0, [2, 14]);
    sim.world.store.retries[harvester] = 2;
    despawnEntity(sim.world, sim.world.store.targetId[harvester]);
    sim.step();
    expect(sim.world.store.targetId[harvester]).toBe(spare);
    expect(sim.world.store.retries[harvester]).toBe(0);
  });

  it("restarts after the mining position has to be corrected", () => {
    const { sim, harvester } = started();
    const { store } = sim.world;
    store.state[harvester] = HarvestState.Mining;
    store.x[harvester] = fromInt(14);
    store.retries[harvester] = 2;
    sim.step();
    expect(stateOf(sim, harvester)).toBe(HarvestState.ToGlint);
    expect(store.retries[harvester]).toBe(0);
  });

  it("restarts after the glint cell on the way is depleted", () => {
    const { sim, harvester } = started();
    sim.world.store.retries[harvester] = 2;
    sim.world.grid.setGlint(6, 2, 0);
    sim.step();
    expect([sim.world.store.destX[harvester], sim.world.store.destY[harvester]]).toEqual([12, 12]);
    expect(sim.world.store.retries[harvester]).toBe(0);
  });

  it("restarts after the glint cell being mined is depleted", () => {
    const { sim, harvester } = started();
    const { store } = sim.world;
    store.state[harvester] = HarvestState.Mining;
    store.x[harvester] = fromInt(6);
    store.y[harvester] = fromInt(2);
    store.retries[harvester] = 2;
    sim.world.grid.setGlint(6, 2, 0);
    sim.step();
    expect(store.retries[harvester]).toBe(0);
  });

  it("restarts when partial cargo goes home because no other field is left", () => {
    const { sim, harvester } = started(5);
    sim.world.grid.setGlint(12, 12, 0);
    sim.world.store.retries[harvester] = 2;
    sim.world.store.order[harvester] = Order.Idle;
    sim.step();
    expect(stateOf(sim, harvester)).toBe(HarvestState.ToRefinery);
    expect(sim.world.store.retries[harvester]).toBe(0);
  });

  it("restarts after unloading before the next glint leg", () => {
    const { sim, harvester, refinery } = started(CAPACITY);
    const { store } = sim.world;
    store.state[harvester] = HarvestState.Unloading;
    store.targetId[harvester] = refinery;
    store.refineryGen[harvester] = store.gen[refinery];
    store.cargo[harvester] = 0;
    store.retries[harvester] = 2;
    sim.step();
    expect(stateOf(sim, harvester)).toBe(HarvestState.ToGlint);
    expect(store.retries[harvester]).toBe(0);
  });

  it("restarts on a fresh harvest command", () => {
    const { sim, harvester } = started();
    sim.world.store.retries[harvester] = 3;
    order(sim, [harvester]);
    sim.step();
    expect(sim.world.store.retries[harvester]).toBe(0);
  });

  it("restarts when a full harvester finishes mining and heads home", () => {
    const { sim, harvester } = started();
    const { store } = sim.world;
    store.state[harvester] = HarvestState.Mining;
    store.x[harvester] = fromInt(6);
    store.cargo[harvester] = CAPACITY - 1;
    store.retries[harvester] = 2;
    sim.step();
    expect(stateOf(sim, harvester)).toBe(HarvestState.ToRefinery);
    expect(store.retries[harvester]).toBe(0);
  });
});

describe("the patience timer", () => {
  it("is full when the trip home begins", () => {
    const sim = makeEconomySim({ movement: false });
    spawnAt(sim, REFINERY_DEF, 0, [10, 2]);
    const harvester = spawnAt(sim, HARVESTER_DEF, 0, [2, 2]);
    sim.world.store.cargo[harvester] = CAPACITY;
    order(sim, [harvester]);
    sim.step();
    expect(sim.world.store.timer[harvester]).toBe(PATIENCE_TICKS);
  });

  it("is not spent while the harvester travels", () => {
    const sim = makeEconomySim({ harvesterSpeed: 200 });
    spawnAt(sim, REFINERY_DEF, 0, [10, 2]);
    const harvester = spawnAt(sim, HARVESTER_DEF, 0, [2, 2]);
    sim.world.store.cargo[harvester] = CAPACITY;
    order(sim, [harvester]);
    runTicks(sim, 5);
    expect(sim.world.store.timer[harvester]).toBe(PATIENCE_TICKS);
  });
});

describe("a refinery that cannot be reached", () => {
  const WALLS: Tile[] = [
    [7, 7],
    [9, 7],
    [11, 7],
    [13, 7],
    [15, 7],
    [7, 13],
    [9, 13],
    [11, 13],
    [13, 13],
    [15, 13],
    [7, 9],
    [7, 11],
    [15, 9],
    [15, 11],
  ];

  function sealed(): { sim: Sim; harvester: number } {
    const sim = makeEconomySim({ harvesterSpeed: 200 });
    spawnAt(sim, REFINERY_DEF, 0, [10, 10]);
    for (const tile of WALLS) spawnAt(sim, TURRET_DEF, 0, tile);
    const harvester = spawnAt(sim, HARVESTER_DEF, 0, [2, 2]);
    sim.world.store.cargo[harvester] = CAPACITY;
    order(sim, [harvester], 0, 0);
    return { sim, harvester };
  }

  it("is retried, then waited for, then given up on with the cargo kept", () => {
    const { sim, harvester } = sealed();
    for (let tick = 0; tick < PATIENCE_TICKS - 100; tick++) {
      sim.step();
      expect(stateOf(sim, harvester)).not.toBe(HarvestState.Idle);
    }
    runTicks(sim, 3 * PATIENCE_TICKS);
    expect(stateOf(sim, harvester)).toBe(HarvestState.Idle);
    expect(cargoOf(sim, harvester)).toBe(CAPACITY);
    expect(suppliesOf(sim)).toBe(100);
  });

  it("goes idle at once when every ring tile is a structure", () => {
    const sim = makeEconomySim({ harvesterSpeed: 200 });
    spawnAt(sim, REFINERY_DEF, 0, [10, 10]);
    for (const tile of [
      [9, 8],
      [11, 8],
      [13, 8],
      [8, 10],
      [13, 10],
      [9, 12],
      [11, 12],
      [13, 12],
    ] as const)
      spawnAt(sim, TURRET_DEF, 0, tile);
    const harvester = spawnAt(sim, HARVESTER_DEF, 0, [2, 2]);
    sim.world.store.cargo[harvester] = CAPACITY;
    order(sim, [harvester], 0, 0);
    sim.step();
    expect(stateOf(sim, harvester)).toBe(HarvestState.Idle);
    expect(cargoOf(sim, harvester)).toBe(CAPACITY);
  });
});

describe("refinery generations beyond 255", () => {
  it("still link a harvester to a refinery whose slot was reused 300 times", () => {
    const sim = makeEconomySim({ harvesterSpeed: 200 });
    for (let round = 0; round < 300; round++) {
      despawnEntity(sim.world, spawnAt(sim, REFINERY_DEF, 0, [10, 2]));
    }
    const refinery = spawnAt(sim, REFINERY_DEF, 0, [10, 2]);
    expect(sim.world.store.gen[refinery]).toBeGreaterThan(255);
    const harvester = spawnAt(sim, HARVESTER_DEF, 0, [2, 2]);
    sim.world.store.cargo[harvester] = CAPACITY;
    order(sim, [harvester]);
    runTicks(sim, 200);
    expect(cargoOf(sim, harvester)).toBe(0);
    expect(suppliesOf(sim)).toBe(100 + CAPACITY * CREDITS_PER_UNIT);
  });
});
