import { describe, expect, it } from "vitest";
import { HarvestState } from "../../src/sim/harvestState";
import { Order } from "../../src/sim/orderState";
import { despawnEntity } from "../../src/sim/world";
import {
  CAPACITY,
  CREDITS_PER_UNIT,
  HARVESTER_DEF,
  REFINERY_DEF,
  cargoOf,
  makeEconomySim,
  order,
  runTicks,
  scene,
  spawnAt,
  stateOf,
  suppliesOf,
} from "./helpers/economyFixture";

describe("safe idling", () => {
  it("idles with its cargo when no refinery exists", () => {
    const sim = makeEconomySim();
    sim.world.grid.setGlint(6, 2, 100);
    const harvester = spawnAt(sim, HARVESTER_DEF, 0, [2, 2]);
    order(sim, [harvester]);
    runTicks(sim, 60);
    expect(stateOf(sim, harvester)).toBe(HarvestState.Idle);
    expect(cargoOf(sim, harvester)).toBe(CAPACITY);
    expect(suppliesOf(sim)).toBe(100);
  });

  it("idles and stops moving when there is no glint anywhere", () => {
    const { sim, harvester } = scene(0);
    sim.world.store.order[harvester] = Order.Move;
    order(sim, [harvester]);
    runTicks(sim, 30);
    expect(stateOf(sim, harvester)).toBe(HarvestState.Idle);
    expect(sim.world.store.order[harvester]).toBe(Order.Idle);
  });

  it("stops the harvester when the field runs out while it travels home empty-handed", () => {
    const { sim, harvester } = scene(CAPACITY);
    order(sim, [harvester]);
    runTicks(sim, 200);
    expect(stateOf(sim, harvester)).toBe(HarvestState.Idle);
    expect(sim.world.store.order[harvester]).toBe(Order.Idle);
  });

  it("idles when its player no longer exists", () => {
    const { sim, harvester } = scene(CAPACITY);
    order(sim, [harvester]);
    sim.world.store.cargo[harvester] = CAPACITY;
    runTicks(sim, 14);
    sim.world.players.length = 0;
    runTicks(sim, 30);
    expect(stateOf(sim, harvester)).toBe(HarvestState.Idle);
    expect(sim.world.store.order[harvester]).toBe(Order.Idle);
  });
});

describe("refinery destroyed mid-trip", () => {
  it("reroutes to another refinery while travelling", () => {
    const { sim, harvester, refinery } = scene();
    const backup = spawnAt(sim, REFINERY_DEF, 0, [2, 12]);
    sim.world.store.cargo[harvester] = CAPACITY;
    order(sim, [harvester]);
    runTicks(sim, 2);
    despawnEntity(sim.world, refinery);
    runTicks(sim, 1);
    expect(sim.world.store.targetId[harvester]).toBe(backup);
    runTicks(sim, 60);
    expect(suppliesOf(sim)).toBeGreaterThanOrEqual(100 + CAPACITY * CREDITS_PER_UNIT);
  });

  it("idles keeping its cargo when the last refinery dies", () => {
    const { sim, harvester, refinery } = scene();
    sim.world.store.cargo[harvester] = CAPACITY;
    order(sim, [harvester]);
    runTicks(sim, 1);
    expect(sim.world.store.order[harvester]).toBe(Order.Move);
    despawnEntity(sim.world, refinery);
    runTicks(sim, 5);
    expect(stateOf(sim, harvester)).toBe(HarvestState.Idle);
    expect(sim.world.store.order[harvester]).toBe(Order.Idle);
    expect(cargoOf(sim, harvester)).toBe(CAPACITY);
  });

  it("stops unloading and keeps the remainder when the refinery dies", () => {
    const { sim, harvester, refinery } = scene();
    sim.world.store.cargo[harvester] = CAPACITY;
    order(sim, [harvester]);
    for (let i = 0; i < 60 && stateOf(sim, harvester) !== HarvestState.Unloading; i++) sim.step();
    runTicks(sim, 1);
    despawnEntity(sim.world, refinery);
    runTicks(sim, 5);
    expect(stateOf(sim, harvester)).toBe(HarvestState.Idle);
    expect(cargoOf(sim, harvester)).toBeGreaterThan(0);
    expect(100 + (CAPACITY - cargoOf(sim, harvester)) * CREDITS_PER_UNIT).toBe(suppliesOf(sim));
  });
});

describe("harvester destroyed", () => {
  it("loses its cargo without paying anyone", () => {
    const { sim, harvester } = scene();
    order(sim, [harvester]);
    for (let i = 0; i < 60 && cargoOf(sim, harvester) === 0; i++) sim.step();
    expect(cargoOf(sim, harvester)).toBeGreaterThan(0);
    despawnEntity(sim.world, harvester);
    runTicks(sim, 60);
    expect(suppliesOf(sim)).toBe(100);
    expect(cargoOf(sim, harvester)).toBe(0);
  });
});

describe("two harvesters on one cell", () => {
  it("never mine more than the cell holds", () => {
    const { sim, harvester } = scene(12);
    const second = spawnAt(sim, HARVESTER_DEF, 0, [2, 3]);
    order(sim, [harvester, second]);
    runTicks(sim, 120);
    expect(sim.world.grid.glint(6, 2)).toBe(0);
    expect(suppliesOf(sim)).toBe(100 + 12 * CREDITS_PER_UNIT);
  });
});
