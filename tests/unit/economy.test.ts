import { describe, expect, it } from "vitest";
import { HarvestState } from "../../src/sim/harvestState";
import { despawnEntity } from "../../src/sim/world";
import {
  CAPACITY,
  CREDITS_PER_UNIT,
  HARVESTER_DEF,
  RATE,
  REFINERY_DEF,
  UNLOAD_RATE,
  cargoOf,
  makeEconomySim,
  order,
  runTicks,
  scene,
  spawnAt,
  stateOf,
  suppliesOf,
} from "./helpers/economyFixture";

describe("harvester state machine", () => {
  it("walks idle -> toGlint -> mining -> toRefinery -> unloading -> toGlint", () => {
    const { sim, harvester } = scene();
    expect(stateOf(sim, harvester)).toBe(HarvestState.Idle);
    order(sim, [harvester]);
    const seen: number[] = [];
    for (let i = 0; i < 80; i++) {
      sim.step();
      const state = stateOf(sim, harvester);
      if (seen[seen.length - 1] !== state) seen.push(state);
    }
    expect(seen.slice(0, 5)).toEqual([
      HarvestState.ToGlint,
      HarvestState.Mining,
      HarvestState.ToRefinery,
      HarvestState.Unloading,
      HarvestState.ToGlint,
    ]);
  });

  it("stays idle without an order", () => {
    const { sim, harvester } = scene();
    runTicks(sim, 30);
    expect(stateOf(sim, harvester)).toBe(HarvestState.Idle);
    expect(sim.world.grid.glint(6, 2)).toBe(1000);
  });

  it("loads the data-driven rate per tick and caps at capacity", () => {
    const { sim, harvester } = scene();
    order(sim, [harvester]);
    const loads: number[] = [];
    for (let i = 0; i < 12; i++) {
      sim.step();
      if (stateOf(sim, harvester) === HarvestState.Mining) loads.push(cargoOf(sim, harvester));
    }
    expect(loads).toEqual([0, RATE, 2 * RATE, 3 * RATE]);
    expect(sim.world.grid.glint(6, 2)).toBe(1000 - CAPACITY);
  });

  it("takes only what is left in the final partial load", () => {
    const { sim, harvester } = scene(7);
    order(sim, [harvester]);
    runTicks(sim, 12);
    expect(cargoOf(sim, harvester)).toBeLessThanOrEqual(7);
    expect(sim.world.grid.glint(6, 2)).toBe(0);
  });

  it("never carries more than capacity over a long run", () => {
    const { sim, harvester } = scene();
    order(sim, [harvester]);
    for (let i = 0; i < 400; i++) {
      sim.step();
      expect(cargoOf(sim, harvester)).toBeLessThanOrEqual(CAPACITY);
    }
  });
});

describe("unloading", () => {
  it("credits the owner at the refinery rate and empties the cargo", () => {
    const { sim, harvester } = scene();
    order(sim, [harvester]);
    let previous = suppliesOf(sim);
    const gains: number[] = [];
    for (let i = 0; i < 80; i++) {
      sim.step();
      const supplies = suppliesOf(sim);
      if (supplies !== previous) gains.push(supplies - previous);
      previous = supplies;
    }
    expect(gains.slice(0, CAPACITY / UNLOAD_RATE)).toEqual(
      Array<number>(CAPACITY / UNLOAD_RATE).fill(UNLOAD_RATE * CREDITS_PER_UNIT),
    );
    expect(suppliesOf(sim, 1)).toBe(50);
  });

  it("pays a final partial unload exactly", () => {
    const { sim, harvester } = scene(6);
    order(sim, [harvester]);
    runTicks(sim, 80);
    expect(suppliesOf(sim)).toBe(100 + 6 * CREDITS_PER_UNIT);
    expect(cargoOf(sim, harvester)).toBe(0);
  });

  it("credits the harvester owner, not the refinery owner", () => {
    const sim = makeEconomySim();
    sim.world.grid.setGlint(6, 2, 20);
    const harvester = spawnAt(sim, HARVESTER_DEF, 1, [2, 2]);
    spawnAt(sim, REFINERY_DEF, 1, [10, 2]);
    sim.submit({ type: "harvest", unitIds: [harvester], x: 6, y: 2 }, 1);
    runTicks(sim, 80);
    expect(suppliesOf(sim, 1)).toBe(50 + 20 * CREDITS_PER_UNIT);
    expect(suppliesOf(sim)).toBe(100);
  });

  it("keeps the loop going until the field is gone", () => {
    const { sim, harvester } = scene(CAPACITY * 3);
    order(sim, [harvester]);
    runTicks(sim, 400);
    expect(suppliesOf(sim)).toBe(100 + CAPACITY * 3 * CREDITS_PER_UNIT);
    expect(stateOf(sim, harvester)).toBe(HarvestState.Idle);
  });
});

describe("glint depletion", () => {
  it("turns an emptied cell into sand and moves on to the next cell", () => {
    const { sim, harvester } = scene(RATE);
    sim.world.grid.setGlint(6, 6, 100);
    order(sim, [harvester]);
    runTicks(sim, 10);
    expect(sim.world.grid.glint(6, 2)).toBe(0);
    expect(sim.world.grid.terrain(6, 2)).toBe("sand");
    runTicks(sim, 30);
    expect(sim.world.grid.glint(6, 6)).toBeLessThan(100);
  });

  it("breaks glint distance ties toward the top-left cell", () => {
    const sim = makeEconomySim();
    sim.world.grid.setGlint(8, 4, 50);
    sim.world.grid.setGlint(4, 8, 50);
    const harvester = spawnAt(sim, HARVESTER_DEF, 0, [6, 6]);
    order(sim, [harvester], 6, 6);
    sim.step();
    expect([sim.world.store.destX[harvester], sim.world.store.destY[harvester]]).toEqual([8, 4]);
  });

  it("redirects an order at a barren tile to the nearest glint", () => {
    const { sim, harvester } = scene();
    order(sim, [harvester], 3, 3);
    runTicks(sim, 25);
    expect(sim.world.grid.glint(6, 2)).toBeLessThan(1000);
  });

  it("looks for glint around the commanded cell, not around the unit", () => {
    const sim = makeEconomySim();
    sim.world.grid.setGlint(4, 2, 50);
    sim.world.grid.setGlint(20, 20, 50);
    const harvester = spawnAt(sim, HARVESTER_DEF, 0, [2, 2]);
    order(sim, [harvester], 19, 19);
    sim.step();
    expect([sim.world.store.destX[harvester], sim.world.store.destY[harvester]]).toEqual([20, 20]);
  });
});

describe("harvest command", () => {
  it("rejects units owned by another player", () => {
    const { sim, harvester } = scene();
    sim.submit({ type: "harvest", unitIds: [harvester], x: 6, y: 2 }, 1);
    expect(sim.step()).toEqual([{ type: "commandRejected", reason: "wrongOwner", player: 1 }]);
    expect(stateOf(sim, harvester)).toBe(HarvestState.Idle);
  });

  it("sends a full harvester straight home", () => {
    const { sim, harvester } = scene();
    sim.world.store.cargo[harvester] = CAPACITY;
    order(sim, [harvester]);
    sim.step();
    expect(stateOf(sim, harvester)).toBe(HarvestState.ToRefinery);
  });

  it("resumes mining after a re-order while partly loaded", () => {
    const { sim, harvester } = scene();
    sim.world.store.cargo[harvester] = 5;
    order(sim, [harvester]);
    sim.step();
    expect(stateOf(sim, harvester)).toBe(HarvestState.ToGlint);
  });

  it("keeps mining while one unit short of capacity", () => {
    const { sim, harvester } = scene();
    sim.world.store.cargo[harvester] = CAPACITY - 1;
    order(sim, [harvester]);
    sim.step();
    expect(stateOf(sim, harvester)).toBe(HarvestState.ToGlint);
  });

  it("takes a single unit home when no glint is left", () => {
    const { sim, harvester } = scene(0);
    sim.world.store.cargo[harvester] = 1;
    order(sim, [harvester]);
    sim.step();
    expect(stateOf(sim, harvester)).toBe(HarvestState.ToRefinery);
  });

  it("picks the glint with the smaller straight-line distance", () => {
    const sim = makeEconomySim();
    sim.world.grid.setGlint(5, 0, 50);
    sim.world.grid.setGlint(3, 3, 50);
    const harvester = spawnAt(sim, HARVESTER_DEF, 0, [20, 20]);
    order(sim, [harvester], 0, 0);
    sim.step();
    expect([sim.world.store.destX[harvester], sim.world.store.destY[harvester]]).toEqual([3, 3]);
  });

  it("starts moving on the tick the command is applied", () => {
    const { sim, harvester } = scene();
    order(sim, [harvester]);
    sim.step();
    expect(sim.world.store.x[harvester]).toBeGreaterThan(2 << 16);
  });
});

describe("refinery choice", () => {
  it("delivers to the nearest own refinery", () => {
    const { sim, harvester, refinery } = scene();
    spawnAt(sim, REFINERY_DEF, 0, [20, 20]);
    sim.world.store.cargo[harvester] = CAPACITY;
    order(sim, [harvester]);
    sim.step();
    expect(sim.world.store.targetId[harvester]).toBe(refinery);
  });

  it("ignores refineries owned by other players", () => {
    const { sim, harvester, refinery } = scene();
    spawnAt(sim, REFINERY_DEF, 1, [4, 2]);
    const own = spawnAt(sim, REFINERY_DEF, 0, [18, 18]);
    despawnEntity(sim.world, refinery);
    sim.world.store.cargo[harvester] = CAPACITY;
    order(sim, [harvester]);
    sim.step();
    expect(sim.world.store.targetId[harvester]).toBe(own);
  });

  it("measures distance in both axes", () => {
    const sim = makeEconomySim();
    const harvester = spawnAt(sim, HARVESTER_DEF, 0, [10, 10]);
    spawnAt(sim, REFINERY_DEF, 0, [10, 4]);
    const closer = spawnAt(sim, REFINERY_DEF, 0, [14, 10]);
    sim.world.store.cargo[harvester] = CAPACITY;
    order(sim, [harvester]);
    sim.step();
    expect(sim.world.store.targetId[harvester]).toBe(closer);
  });

  it("breaks distance ties toward the lowest id", () => {
    const sim = makeEconomySim();
    sim.world.grid.setGlint(6, 2, 100);
    const harvester = spawnAt(sim, HARVESTER_DEF, 0, [10, 10]);
    const first = spawnAt(sim, REFINERY_DEF, 0, [6, 10]);
    spawnAt(sim, REFINERY_DEF, 0, [14, 10]);
    sim.world.store.cargo[harvester] = CAPACITY;
    order(sim, [harvester]);
    sim.step();
    expect(sim.world.store.targetId[harvester]).toBe(first);
  });
});
