import { describe, expect, it } from "vitest";
import { HarvestState } from "../../src/sim/harvestState";
import { fromInt } from "../../src/sim/fixed";
import { Order } from "../../src/sim/orderState";
import type { Sim } from "../../src/sim/tick";
import { despawnEntity } from "../../src/sim/world";
import {
  CAPACITY,
  CREDITS_PER_UNIT,
  REFINERY_DEF,
  TANK_DEF,
  cargoOf,
  order,
  runTicks,
  scene,
  spawnAt,
  stateOf,
  suppliesOf,
} from "./helpers/economyFixture";

function forceMining(sim: Sim, harvester: number): void {
  const { store } = sim.world;
  store.state[harvester] = HarvestState.Mining;
  store.destX[harvester] = 6;
  store.destY[harvester] = 2;
}

describe("mining needs the harvester at its cell", () => {
  it("does not mine from far away and heads back to the cell", () => {
    const { sim, harvester } = scene();
    forceMining(sim, harvester);
    sim.step();
    expect(cargoOf(sim, harvester)).toBe(0);
    expect(sim.world.grid.glint(6, 2)).toBe(1000);
    expect(stateOf(sim, harvester)).toBe(HarvestState.ToGlint);
    expect(sim.world.store.order[harvester]).toBe(Order.Move);
    expect([sim.world.store.destX[harvester], sim.world.store.destY[harvester]]).toEqual([6, 2]);
  });

  it("mines from a neighbouring tile", () => {
    const { sim, harvester } = scene();
    sim.world.store.x[harvester] = fromInt(7);
    sim.world.store.y[harvester] = fromInt(3);
    forceMining(sim, harvester);
    sim.step();
    expect(cargoOf(sim, harvester)).toBeGreaterThan(0);
  });

  it("does not mine from two tiles away on either axis", () => {
    for (const [x, y] of [
      [8, 2],
      [4, 2],
      [6, 4],
      [6, 0],
    ]) {
      const { sim, harvester } = scene();
      sim.world.store.x[harvester] = fromInt(x);
      sim.world.store.y[harvester] = fromInt(y);
      forceMining(sim, harvester);
      sim.step();
      expect(cargoOf(sim, harvester)).toBe(0);
    }
  });
});

describe("a full harvester that is mining", () => {
  it("heads home exactly when cargo reaches capacity", () => {
    const { sim, harvester } = scene();
    forceMining(sim, harvester);
    sim.world.store.x[harvester] = fromInt(6);
    sim.world.store.y[harvester] = fromInt(2);
    sim.world.store.cargo[harvester] = CAPACITY;
    sim.step();
    expect(stateOf(sim, harvester)).toBe(HarvestState.ToRefinery);
    expect(sim.world.grid.glint(6, 2)).toBe(1000);
  });
});

describe("a full harvester whose cell ran dry", () => {
  it("still goes home instead of looking for another cell", () => {
    const { sim, harvester } = scene();
    sim.world.grid.setGlint(14, 14, 50);
    forceMining(sim, harvester);
    sim.world.grid.setGlint(6, 2, 0);
    sim.world.store.x[harvester] = fromInt(6);
    sim.world.store.y[harvester] = fromInt(2);
    sim.world.store.cargo[harvester] = CAPACITY;
    sim.step();
    expect(stateOf(sim, harvester)).toBe(HarvestState.ToRefinery);
  });
});

describe("unloading needs the harvester at the refinery", () => {
  it("pays nothing when moved away and returns to the refinery", () => {
    const { sim, harvester, refinery } = scene();
    sim.world.store.cargo[harvester] = CAPACITY;
    sim.world.store.state[harvester] = HarvestState.Unloading;
    sim.world.store.targetId[harvester] = refinery;
    sim.world.store.refineryGen[harvester] = sim.world.store.gen[refinery];
    sim.step();
    expect(suppliesOf(sim)).toBe(100);
    expect(cargoOf(sim, harvester)).toBe(CAPACITY);
    expect(stateOf(sim, harvester)).toBe(HarvestState.ToRefinery);
    expect(sim.world.store.order[harvester]).toBe(Order.Move);
  });
});

describe("stale refinery links", () => {
  it("does not deliver to a different refinery that reuses the slot", () => {
    const { sim, harvester, refinery } = scene(0);
    const own = spawnAt(sim, REFINERY_DEF, 0, [2, 14]);
    sim.world.store.cargo[harvester] = CAPACITY;
    order(sim, [harvester]);
    runTicks(sim, 1);
    expect(sim.world.store.targetId[harvester]).toBe(refinery);
    despawnEntity(sim.world, refinery);
    const squatter = spawnAt(sim, REFINERY_DEF, 1, [10, 2]);
    expect(squatter).toBe(refinery);
    runTicks(sim, 1);
    expect(sim.world.store.targetId[harvester]).toBe(own);
    runTicks(sim, 100);
    expect(suppliesOf(sim, 1)).toBe(50);
    expect(suppliesOf(sim)).toBe(100 + CAPACITY * CREDITS_PER_UNIT);
  });

  it("re-picks when the slot is reused by a refinery of the same owner", () => {
    const { sim, harvester, refinery } = scene();
    sim.world.store.cargo[harvester] = CAPACITY;
    order(sim, [harvester]);
    runTicks(sim, 1);
    const generation = sim.world.store.refineryGen[harvester];
    despawnEntity(sim.world, refinery);
    const reborn = spawnAt(sim, REFINERY_DEF, 0, [10, 2]);
    expect(reborn).toBe(refinery);
    runTicks(sim, 1);
    expect(sim.world.store.refineryGen[harvester]).toBe(sim.world.store.gen[reborn]);
    expect(sim.world.store.refineryGen[harvester]).not.toBe(generation);
  });

  it("does not take a unit that reuses the slot for a refinery", () => {
    const { sim, harvester, refinery } = scene();
    sim.world.store.cargo[harvester] = CAPACITY;
    order(sim, [harvester]);
    runTicks(sim, 1);
    despawnEntity(sim.world, refinery);
    const tank = spawnAt(sim, TANK_DEF, 0, [10, 2]);
    expect(tank).toBe(refinery);
    runTicks(sim, 5);
    expect(stateOf(sim, harvester)).toBe(HarvestState.Idle);
  });
});

describe("only harvesters run the state machine", () => {
  it("ignores a non-harvester that carries a harvest state", () => {
    const { sim } = scene();
    const tank = spawnAt(sim, TANK_DEF, 0, [3, 3]);
    sim.world.store.state[tank] = HarvestState.ToGlint;
    sim.world.store.destX[tank] = 6;
    sim.world.store.destY[tank] = 2;
    runTicks(sim, 5);
    expect(sim.world.store.order[tank]).toBe(Order.Idle);
    expect(stateOf(sim, tank)).toBe(HarvestState.ToGlint);
  });
});
