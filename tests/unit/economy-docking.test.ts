import { describe, expect, it } from "vitest";
import { HarvestState } from "../../src/sim/harvestState";
import { toInt } from "../../src/sim/fixed";
import type { EconomyDefs } from "../../src/sim/economyDefs";
import { despawnEntity } from "../../src/sim/world";
import {
  CAPACITY,
  HARVESTER_DEF,
  REFINERY_DEF,
  cargoOf,
  harvestCommand,
  makeEconomySim,
  runTicks,
  spawnAt,
  standardDefs,
  stateOf,
} from "./helpers/economyFixture";

const approaches: [string, [number, number], [number, number]][] = [
  ["left", [2, 2], [9, 2]],
  ["right", [20, 2], [12, 2]],
  ["above", [10, 0], [10, 1]],
  ["below", [10, 12], [10, 4]],
];

describe("docking at the refinery footprint", () => {
  it.each(approaches)("starts unloading from the %s as soon as it touches", (_name, from, dock) => {
    const sim = makeEconomySim();
    spawnAt(sim, REFINERY_DEF, 0, [10, 2]);
    const harvester = spawnAt(sim, HARVESTER_DEF, 0, from);
    sim.world.store.cargo[harvester] = CAPACITY;
    sim.submit(harvestCommand([harvester], 0, 0), 0);
    for (let i = 0; i < 40 && stateOf(sim, harvester) !== HarvestState.Unloading; i++) sim.step();
    expect(stateOf(sim, harvester)).toBe(HarvestState.Unloading);
    expect([toInt(sim.world.store.x[harvester]), toInt(sim.world.store.y[harvester])]).toEqual(
      dock,
    );
  });
});

describe("when movement gives up", () => {
  it("idles a harvester whose route to the glint ended short", () => {
    const sim = makeEconomySim({ mover: false });
    sim.world.grid.setGlint(10, 10, 50);
    const harvester = spawnAt(sim, HARVESTER_DEF, 0, [2, 2]);
    sim.submit(harvestCommand([harvester], 10, 10), 0);
    sim.step();
    expect(stateOf(sim, harvester)).toBe(HarvestState.ToGlint);
    sim.world.store.order[harvester] = 0;
    sim.step();
    expect(stateOf(sim, harvester)).toBe(HarvestState.Idle);
  });

  it("idles a loaded harvester whose route to the refinery ended short", () => {
    const sim = makeEconomySim({ mover: false });
    spawnAt(sim, REFINERY_DEF, 0, [10, 2]);
    const harvester = spawnAt(sim, HARVESTER_DEF, 0, [2, 2]);
    sim.world.store.cargo[harvester] = CAPACITY;
    sim.submit(harvestCommand([harvester], 6, 2), 0);
    sim.step();
    expect(stateOf(sim, harvester)).toBe(HarvestState.ToRefinery);
    sim.world.store.order[harvester] = 0;
    sim.step();
    expect(stateOf(sim, harvester)).toBe(HarvestState.Idle);
  });

  it("starts mining from a tile next to a cell it could not enter", () => {
    const sim = makeEconomySim({ mover: false });
    sim.world.grid.setGlint(6, 2, 50);
    const harvester = spawnAt(sim, HARVESTER_DEF, 0, [5, 3]);
    sim.submit(harvestCommand([harvester], 6, 2), 0);
    runTicks(sim, 3);
    expect(stateOf(sim, harvester)).toBe(HarvestState.Mining);
    expect(cargoOf(sim, harvester)).toBeGreaterThan(0);
  });

  it("does not start mining from two tiles away", () => {
    const sim = makeEconomySim({ mover: false });
    sim.world.grid.setGlint(6, 2, 50);
    const harvester = spawnAt(sim, HARVESTER_DEF, 0, [4, 2]);
    sim.submit(harvestCommand([harvester], 6, 2), 0);
    runTicks(sim, 3);
    expect(stateOf(sim, harvester)).toBe(HarvestState.ToGlint);
  });
});

describe("load sizing and slot reuse", () => {
  it("loads in rate-sized bites and trims the last one to capacity", () => {
    const defs: EconomyDefs = {
      ...standardDefs,
      harvesters: new Map([[HARVESTER_DEF, { capacity: 20, rate: 8 }]]),
    };
    const sim = makeEconomySim({ defs, mover: false });
    sim.world.grid.setGlint(6, 2, 500);
    const harvester = spawnAt(sim, HARVESTER_DEF, 0, [6, 2]);
    sim.submit(harvestCommand([harvester], 6, 2), 0);
    runTicks(sim, 5);
    expect(cargoOf(sim, harvester)).toBe(20);
    expect(sim.world.grid.glint(6, 2)).toBe(480);
  });

  it("sends a harvester home the tick after it becomes full while mining", () => {
    const sim = makeEconomySim({ mover: false });
    spawnAt(sim, REFINERY_DEF, 0, [10, 2]);
    sim.world.grid.setGlint(6, 2, 500);
    const harvester = spawnAt(sim, HARVESTER_DEF, 0, [6, 2]);
    sim.submit(harvestCommand([harvester], 6, 2), 0);
    runTicks(sim, 2);
    expect(stateOf(sim, harvester)).toBe(HarvestState.Mining);
    sim.world.store.cargo[harvester] = CAPACITY;
    sim.step();
    expect(stateOf(sim, harvester)).toBe(HarvestState.ToRefinery);
    expect(sim.world.grid.glint(6, 2)).toBe(500);
  });

  it("does not mistake a freed slot for a refinery when the refinery def is zero", () => {
    const defs: EconomyDefs = {
      harvesters: standardDefs.harvesters,
      refineries: new Map([[0, { unloadRate: 4, creditsPerUnit: 3, footprint: { w: 2, h: 2 } }]]),
    };
    const sim = makeEconomySim({ defs, mover: false });
    const refinery = spawnAt(sim, 0, 0, [10, 2]);
    const harvester = spawnAt(sim, HARVESTER_DEF, 0, [2, 2]);
    sim.world.store.cargo[harvester] = CAPACITY;
    sim.submit(harvestCommand([harvester], 6, 2), 0);
    sim.step();
    expect(sim.world.store.targetId[harvester]).toBe(refinery);
    despawnEntity(sim.world, refinery);
    sim.step();
    expect(stateOf(sim, harvester)).toBe(HarvestState.Idle);
  });
});
