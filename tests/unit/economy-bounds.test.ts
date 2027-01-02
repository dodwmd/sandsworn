import { describe, expect, it } from "vitest";
import { HarvestState } from "../../src/sim/harvestState";
import { economyTables } from "../../src/sim/economyTables";
import { createDefLookup } from "../../src/sim/defs";
import type { Sim } from "../../src/sim/tick";
import { MAX_SUPPLIES } from "../../src/sim/world";
import {
  CAPACITY,
  CREDITS_PER_UNIT,
  HARVESTER_DEF,
  REFINERY_DEF,
  SPEEDS,
  TABLES,
  TURRET_DEF,
  harvestCommand,
  makeEconomySim,
  order,
  runTicks,
  scene,
  spawnAt,
  stateOf,
  suppliesOf,
} from "./helpers/economyFixture";

describe("supplies bounds", () => {
  it("saturates at the int range instead of overflowing", () => {
    const { sim, harvester } = scene(100);
    sim.world.players[0].supplies = MAX_SUPPLIES - 1;
    order(sim, [harvester]);
    for (let i = 0; i < 120; i++) {
      sim.step();
      expect(suppliesOf(sim)).toBeLessThanOrEqual(MAX_SUPPLIES);
      expect(suppliesOf(sim)).toBeGreaterThanOrEqual(0);
    }
    expect(suppliesOf(sim)).toBe(MAX_SUPPLIES);
  });

  it("starts from zero and only ever increases", () => {
    const { sim, harvester } = scene(40);
    sim.world.players[0].supplies = 0;
    order(sim, [harvester]);
    let previous = 0;
    for (let i = 0; i < 200; i++) {
      sim.step();
      expect(suppliesOf(sim)).toBeGreaterThanOrEqual(previous);
      previous = suppliesOf(sim);
    }
    expect(previous).toBe(40 * CREDITS_PER_UNIT);
  });

  it("keeps a full-capacity load inside the int32 cargo array", () => {
    const sim = makeEconomySim();
    sim.world.grid.setGlint(6, 2, 100);
    const harvester = spawnAt(sim, HARVESTER_DEF, 0, [2, 2]);
    order(sim, [harvester]);
    runTicks(sim, 14);
    expect(sim.world.store.cargo[harvester]).toBe(CAPACITY);
  });
});

describe("economyTables", () => {
  it("indexes every table by the shared def index", () => {
    const tables = economyTables(TABLES, createDefLookup(TABLES), SPEEDS);
    expect(tables.capacity[HARVESTER_DEF]).toBe(CAPACITY);
    expect(tables.rate[HARVESTER_DEF]).toBe(5);
    expect(tables.capacity[REFINERY_DEF]).toBe(0);
    expect(tables.unloadRate[REFINERY_DEF]).toBe(4);
    expect(tables.creditsPerUnit[REFINERY_DEF]).toBe(CREDITS_PER_UNIT);
    expect(tables.unloadRate[HARVESTER_DEF]).toBe(0);
    expect(tables.capacity).toHaveLength(TABLES.structures.size + TABLES.units.size);
  });
});

type Tile = readonly [number, number];

const START_SUPPLIES = 100;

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

  it("never walks to fields walled in by structures and idles when none is left", () => {
    const { sim, harvester } = twoWalledFields();
    const start = [sim.world.store.x[harvester], sim.world.store.y[harvester]];
    runTicks(sim, 300);
    expect([sim.world.store.x[harvester], sim.world.store.y[harvester]]).toEqual(start);
    expect(stateOf(sim, harvester)).toBe(HarvestState.Idle);
    expect(sim.world.grid.glint(6, 6) + sim.world.grid.glint(6, 16)).toBe(1000);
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
