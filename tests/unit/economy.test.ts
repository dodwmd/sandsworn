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
  harvestCommand,
  makeEconomySim,
  order,
  runTicks,
  scene,
  spawnAt,
  stateOf,
} from "./helpers/economyFixture";

describe("harvester state machine", () => {
  it("walks idle -> toGlint -> mining -> toRefinery -> unloading -> toGlint", () => {
    const { sim, harvester } = scene();
    expect(stateOf(sim, harvester)).toBe(HarvestState.Idle);
    order(sim, [harvester]);
    const seen: number[] = [];
    for (let i = 0; i < 40; i++) {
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
    runTicks(sim, 8);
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
    let previous = sim.world.players[0].supplies;
    const gains: number[] = [];
    for (let i = 0; i < 60; i++) {
      sim.step();
      const supplies = sim.world.players[0].supplies;
      if (supplies !== previous) gains.push(supplies - previous);
      previous = supplies;
    }
    expect(gains.slice(0, CAPACITY / UNLOAD_RATE)).toEqual(
      Array<number>(CAPACITY / UNLOAD_RATE).fill(UNLOAD_RATE * CREDITS_PER_UNIT),
    );
    expect(sim.world.players[1].supplies).toBe(50);
  });

  it("pays a final partial unload exactly", () => {
    const { sim, harvester } = scene(6);
    order(sim, [harvester]);
    runTicks(sim, 60);
    expect(sim.world.players[0].supplies).toBe(100 + 6 * CREDITS_PER_UNIT);
    expect(cargoOf(sim, harvester)).toBe(0);
  });

  it("credits the harvester owner, not the refinery owner", () => {
    const sim = makeEconomySim();
    sim.world.grid.setGlint(6, 2, 20);
    const harvester = spawnAt(sim, HARVESTER_DEF, 1, [2, 2]);
    spawnAt(sim, REFINERY_DEF, 1, [10, 2]);
    sim.submit(harvestCommand([harvester], 6, 2), 1);
    runTicks(sim, 60);
    expect(sim.world.players[1].supplies).toBe(50 + 20 * CREDITS_PER_UNIT);
    expect(sim.world.players[0].supplies).toBe(100);
  });

  it("keeps the loop going until the field is gone", () => {
    const { sim, harvester } = scene(CAPACITY * 3);
    order(sim, [harvester]);
    runTicks(sim, 400);
    expect(sim.world.players[0].supplies).toBe(100 + CAPACITY * 3 * CREDITS_PER_UNIT);
    expect(stateOf(sim, harvester)).toBe(HarvestState.Idle);
  });
});

describe("glint depletion", () => {
  it("turns an emptied cell into sand and moves on to the next cell", () => {
    const { sim, harvester } = scene(RATE);
    sim.world.grid.setGlint(6, 6, 100);
    order(sim, [harvester]);
    runTicks(sim, 6);
    expect(sim.world.grid.glint(6, 2)).toBe(0);
    expect(sim.world.grid.terrain(6, 2)).toBe("sand");
    runTicks(sim, 20);
    expect(sim.world.grid.glint(6, 6)).toBeLessThan(100);
  });

  it("retargets when the cell is emptied before arrival", () => {
    const { sim, harvester } = scene(50);
    sim.world.grid.setGlint(7, 6, 50);
    order(sim, [harvester]);
    runTicks(sim, 1);
    sim.world.grid.setGlint(6, 2, 0);
    runTicks(sim, 1);
    expect(sim.world.store.destX[harvester]).toBe(7);
    runTicks(sim, 15);
    expect(sim.world.grid.glint(7, 6)).toBeLessThan(50);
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
    runTicks(sim, 15);
    expect(sim.world.grid.glint(6, 2)).toBeLessThan(1000);
  });
});

describe("harvest command", () => {
  it("rejects units owned by another player", () => {
    const { sim, harvester } = scene();
    sim.submit(harvestCommand([harvester], 6, 2), 1);
    const events = sim.step();
    expect(events).toEqual([{ type: "commandRejected", reason: "wrongOwner", player: 1 }]);
    expect(stateOf(sim, harvester)).toBe(HarvestState.Idle);
  });

  it("ignores units that are not harvesters", () => {
    const { sim, refinery } = scene();
    const bystander = spawnAt(sim, 9, 0, [3, 3]);
    order(sim, [refinery, bystander]);
    runTicks(sim, 3);
    expect(stateOf(sim, refinery)).toBe(HarvestState.Idle);
    expect(stateOf(sim, bystander)).toBe(HarvestState.Idle);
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
});

describe("refinery choice", () => {
  it("delivers to the nearest own refinery", () => {
    const { sim, harvester, refinery } = scene();
    const far = spawnAt(sim, REFINERY_DEF, 0, [20, 20]);
    sim.world.store.cargo[harvester] = CAPACITY;
    order(sim, [harvester]);
    sim.step();
    expect(sim.world.store.targetId[harvester]).toBe(refinery);
    expect(sim.world.store.targetId[harvester]).not.toBe(far);
  });

  it("ignores refineries owned by other players", () => {
    const { sim, harvester, refinery } = scene();
    const enemy = spawnAt(sim, REFINERY_DEF, 1, [4, 2]);
    const own = spawnAt(sim, REFINERY_DEF, 0, [18, 18]);
    despawnEntity(sim.world, refinery);
    sim.world.store.cargo[harvester] = CAPACITY;
    order(sim, [harvester]);
    sim.step();
    expect(sim.world.store.targetId[harvester]).toBe(own);
    expect(sim.world.store.targetId[harvester]).not.toBe(enemy);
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
