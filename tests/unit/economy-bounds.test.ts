import { describe, expect, it } from "vitest";
import { MAX_SUPPLIES } from "../../src/sim/world";
import { economyTables } from "../../src/sim/economyTables";
import { createDefLookup } from "../../src/sim/defs";
import {
  CAPACITY,
  CREDITS_PER_UNIT,
  HARVESTER_DEF,
  REFINERY_DEF,
  TABLES,
  makeEconomySim,
  order,
  runTicks,
  scene,
  spawnAt,
  suppliesOf,
  tablesFor,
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
    const tables = economyTables(TABLES, createDefLookup(TABLES));
    expect(tables.capacity[HARVESTER_DEF]).toBe(CAPACITY);
    expect(tables.rate[HARVESTER_DEF]).toBe(5);
    expect(tables.capacity[REFINERY_DEF]).toBe(0);
    expect(tables.unloadRate[REFINERY_DEF]).toBe(4);
    expect(tables.creditsPerUnit[REFINERY_DEF]).toBe(CREDITS_PER_UNIT);
    expect([tables.footprintW[REFINERY_DEF], tables.footprintH[REFINERY_DEF]]).toEqual([3, 2]);
    expect(tables.unloadRate[HARVESTER_DEF]).toBe(0);
    expect(tables.capacity).toHaveLength(TABLES.structures.size + TABLES.units.size);
  });

  it("clamps absurd capacities so cargo cannot wrap", () => {
    const huge = tablesFor({ capacity: 2 ** 40, rate: 2 ** 40 });
    const tables = economyTables(huge, createDefLookup(huge));
    expect(tables.capacity[HARVESTER_DEF]).toBe(0x7fffffff);
    expect(tables.rate[HARVESTER_DEF]).toBe(0x7fffffff);
  });
});
