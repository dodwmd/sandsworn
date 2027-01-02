import { describe, expect, it } from "vitest";
import { HarvestState } from "../../src/sim/harvestState";
import { toInt } from "../../src/sim/fixed";
import { Order } from "../../src/sim/orderState";
import type { Sim } from "../../src/sim/tick";
import { despawnEntity } from "../../src/sim/world";
import {
  CAPACITY,
  CREDITS_PER_UNIT,
  HARVESTER_DEF,
  REFINERY_DEF,
  TANK_DEF,
  cargoOf,
  makeEconomySim,
  order,
  runTicks,
  scene,
  spawnAt,
  stateOf,
  suppliesOf,
} from "./helpers/economyFixture";

const RICH = 100_000;

function distinctPositions(sim: Sim, ids: number[]): boolean {
  const { x, y } = sim.world.store;
  return new Set(ids.map((id) => `${String(x[id])},${String(y[id])}`)).size === ids.length;
}

describe("a long harvest loop with the real mover", () => {
  it("keeps delivering for 3000 ticks and conserves every unit mined", () => {
    const { sim, harvester } = scene(RICH);
    order(sim, [harvester]);
    const checkpoints: number[] = [];
    for (let tick = 1; tick <= 3000; tick++) {
      sim.step();
      if (tick % 1000 === 0) checkpoints.push(suppliesOf(sim));
    }
    expect(checkpoints[0]).toBeGreaterThan(100);
    expect(checkpoints[1]).toBeGreaterThan(checkpoints[0]);
    expect(checkpoints[2]).toBeGreaterThan(checkpoints[1]);
    const delivered = (suppliesOf(sim) - 100) / CREDITS_PER_UNIT;
    expect(RICH - sim.world.grid.glint(6, 2)).toBe(delivered + cargoOf(sim, harvester));
    expect(stateOf(sim, harvester)).not.toBe(HarvestState.Idle);
  });
});

describe("retargeting with the real mover", () => {
  it("abandons the first cell when a new harvest command arrives mid-trip", () => {
    const { sim, harvester } = scene(500);
    sim.world.grid.setGlint(6, 14, 500);
    order(sim, [harvester]);
    runTicks(sim, 1);
    order(sim, [harvester], 6, 14);
    runTicks(sim, 20);
    expect(sim.world.grid.glint(6, 2)).toBe(500);
    expect(sim.world.grid.glint(6, 14)).toBeLessThan(500);
    runTicks(sim, 200);
    expect(suppliesOf(sim)).toBeGreaterThan(100);
  });

  it("re-plans a route that was already underway", () => {
    const { sim, harvester } = scene(500);
    sim.world.grid.setGlint(20, 20, 500);
    order(sim, [harvester]);
    runTicks(sim, 3);
    order(sim, [harvester], 20, 20);
    runTicks(sim, 120);
    expect(sim.world.grid.glint(20, 20)).toBeLessThan(500);
  });
});

describe("refinery loss with the real mover", () => {
  it("re-picks another refinery and keeps the loop alive", () => {
    const { sim, harvester, refinery } = scene(RICH);
    const backup = spawnAt(sim, REFINERY_DEF, 0, [2, 14]);
    order(sim, [harvester]);
    runTicks(sim, 25);
    despawnEntity(sim.world, refinery);
    const before = suppliesOf(sim);
    const linked = new Set<number>();
    for (let tick = 0; tick < 600; tick++) {
      sim.step();
      linked.add(sim.world.store.targetId[harvester]);
    }
    expect(suppliesOf(sim)).toBeGreaterThan(before + 3 * CAPACITY * CREDITS_PER_UNIT);
    expect(linked.has(backup)).toBe(true);
    expect(linked.has(refinery)).toBe(false);
  });

  it("parks with its load when no refinery is left", () => {
    const { sim, harvester, refinery } = scene(RICH);
    order(sim, [harvester]);
    runTicks(sim, 25);
    despawnEntity(sim.world, refinery);
    runTicks(sim, 200);
    expect(stateOf(sim, harvester)).toBe(HarvestState.Idle);
    expect(sim.world.store.order[harvester]).toBe(Order.Idle);
  });
});

describe("contention with the real mover", () => {
  it("lets three harvesters share one cell and one refinery without overlapping", () => {
    const { sim, harvester } = scene(300);
    const crew = [
      harvester,
      spawnAt(sim, HARVESTER_DEF, 0, [2, 3]),
      spawnAt(sim, HARVESTER_DEF, 0, [3, 2]),
    ];
    order(sim, crew);
    for (let tick = 0; tick < 1500; tick++) {
      sim.step();
      expect(distinctPositions(sim, crew)).toBe(true);
    }
    expect(sim.world.grid.glint(6, 2)).toBe(0);
    expect(suppliesOf(sim)).toBe(100 + 300 * CREDITS_PER_UNIT);
    expect(crew.map((id) => stateOf(sim, id))).toEqual([0, 0, 0]);
  });

  it("unloads four full harvesters at one refinery", () => {
    const sim = makeEconomySim();
    spawnAt(sim, REFINERY_DEF, 0, [10, 10]);
    const crew = [
      spawnAt(sim, HARVESTER_DEF, 0, [2, 10]),
      spawnAt(sim, HARVESTER_DEF, 0, [2, 11]),
      spawnAt(sim, HARVESTER_DEF, 0, [18, 10]),
      spawnAt(sim, HARVESTER_DEF, 0, [18, 11]),
    ];
    for (const id of crew) sim.world.store.cargo[id] = CAPACITY;
    order(sim, crew, 12, 12);
    runTicks(sim, 300);
    expect(suppliesOf(sim)).toBe(100 + 4 * CAPACITY * CREDITS_PER_UNIT);
    expect(crew.map((id) => cargoOf(sim, id))).toEqual([0, 0, 0, 0]);
  });
});

describe("a harvester parked in a corridor", () => {
  function corridor(blockerOrder: number): { sim: Sim; blocker: number; follower: number } {
    const sim = makeEconomySim();
    for (let x = 0; x < 24; x++) {
      for (const y of [3, 5]) sim.world.store.order[spawnAt(sim, TANK_DEF, 1, [x, y])] = Order.Hold;
    }
    sim.world.grid.setGlint(22, 4, 100);
    const blocker = spawnAt(sim, HARVESTER_DEF, 0, [12, 4]);
    sim.world.store.order[blocker] = blockerOrder;
    const follower = spawnAt(sim, HARVESTER_DEF, 0, [2, 4]);
    return { sim, blocker, follower };
  }

  it("makes the follower wait at once instead of walking into a blocker that holds", () => {
    const { sim, blocker, follower } = corridor(Order.Hold);
    order(sim, [follower], 22, 4);
    runTicks(sim, 80);
    expect(stateOf(sim, follower)).toBe(HarvestState.WaitingForCell);
    expect(sim.world.store.order[follower]).toBe(Order.Idle);
    expect(toInt(sim.world.store.x[follower])).toBe(2);
    expect(stateOf(sim, blocker)).toBe(HarvestState.Idle);
    expect(sim.world.grid.glint(22, 4)).toBe(100);
  });

  it("passes an idle friendly blocker in the corridor and mines the field", () => {
    const { sim, blocker, follower } = corridor(Order.Idle);
    order(sim, [follower], 22, 4);
    runTicks(sim, 400);
    expect(sim.world.grid.glint(22, 4)).toBeLessThan(100);
    expect(toInt(sim.world.store.x[blocker])).toBe(11);
  });

  it("lets the follower through once the blocker leaves", () => {
    const { sim, blocker, follower } = corridor(Order.Hold);
    despawnEntity(sim.world, blocker);
    order(sim, [follower], 22, 4);
    runTicks(sim, 60);
    expect(sim.world.grid.glint(22, 4)).toBeLessThan(100);
  });
});

describe("system order", () => {
  it("sees the failed route in the same tick the mover gives up", () => {
    const sim = makeEconomySim();
    sim.world.grid.setGlint(20, 5, 100);
    const harvester = spawnAt(sim, HARVESTER_DEF, 0, [5, 5]);
    for (const [dx, dy] of [
      [-1, -1],
      [0, -1],
      [1, -1],
      [-1, 0],
      [1, 0],
      [-1, 1],
      [0, 1],
      [1, 1],
    ]) {
      sim.world.store.order[spawnAt(sim, TANK_DEF, 1, [5 + dx, 5 + dy])] = Order.Hold;
    }
    order(sim, [harvester], 20, 5);
    sim.step();
    expect(stateOf(sim, harvester)).toBe(HarvestState.WaitingForCell);
  });
});
