import { describe, expect, it } from "vitest";
import { toInt } from "../../src/sim/fixed";
import { HarvestState } from "../../src/sim/harvestState";
import { Order } from "../../src/sim/orderState";
import type { Sim } from "../../src/sim/tick";
import {
  HARVESTER_DEF,
  LIFTER_DEF,
  REFINERY_DEF,
  CAPACITY,
  CREDITS_PER_UNIT,
  cargoOf,
  makeEconomySim,
  order,
  runTicks,
  scene,
  spawnAt,
  stateOf,
  suppliesOf,
  withLifter,
  type Scene,
} from "./helpers/economyFixture";

const FIELD = { x: 6, y: 2 };
const ELSEWHERE = { x: 2, y: 12 };
const PLAYER = 0;

function standsIdle(sim: Sim, id: number): boolean {
  const { store } = sim.world;
  return store.state[id] === HarvestState.Idle && store.order[id] === Order.Idle;
}

function deliveriesWithin(made: Scene, ticks: number): number {
  const { sim, harvester } = made;
  let deliveries = 0;
  let before = cargoOf(sim, harvester);
  for (let tick = 0; tick < ticks; tick++) {
    sim.step();
    if (before > 0 && cargoOf(sim, harvester) === 0) deliveries++;
    before = cargoOf(sim, harvester);
  }
  return deliveries;
}

function loopingScene(): Scene {
  const made = scene();
  order(made.sim, [made.harvester]);
  return made;
}

function stepUntilState(made: Scene, state: number): void {
  for (let i = 0; i < 100 && stateOf(made.sim, made.harvester) !== state; i++) made.sim.step();
  expect(stateOf(made.sim, made.harvester)).toBe(state);
}

function minedSome(made: Scene): void {
  for (let i = 0; i < 100 && cargoOf(made.sim, made.harvester) < 10; i++) made.sim.step();
  expect(stateOf(made.sim, made.harvester)).toBe(HarvestState.Mining);
}

describe("a harvester with no order", () => {
  it("stays idle beside a glint field and never starts mining", () => {
    const { sim, harvester } = scene();
    runTicks(sim, 200);
    expect(standsIdle(sim, harvester)).toBe(true);
    expect(cargoOf(sim, harvester)).toBe(0);
  });
});

describe("a plain order that is not harvest", () => {
  it.each([
    ["move", FIELD],
    ["move", ELSEWHERE],
    ["attackMove", FIELD],
    ["attackMove", ELSEWHERE],
  ] as const)("%s to %j goes there and then idles without mining", (type, at) => {
    const { sim, harvester } = scene();
    sim.submit({ type, unitIds: [harvester], ...at }, PLAYER);
    runTicks(sim, 200);
    const { store } = sim.world;
    expect([toInt(store.x[harvester]), toInt(store.y[harvester])]).toEqual([at.x, at.y]);
    expect(standsIdle(sim, harvester)).toBe(true);
    expect(cargoOf(sim, harvester)).toBe(0);
    expect(sim.world.grid.glint(FIELD.x, FIELD.y)).toBe(1000);
  });

  it("ends a harvest loop and the harvester then stays idle where it arrived", () => {
    const made = loopingScene();
    runTicks(made.sim, 30);
    made.sim.submit({ type: "move", unitIds: [made.harvester], ...ELSEWHERE }, PLAYER);
    runTicks(made.sim, 100);
    const supplies = suppliesOf(made.sim);
    runTicks(made.sim, 300);
    expect(standsIdle(made.sim, made.harvester)).toBe(true);
    expect(suppliesOf(made.sim)).toBe(supplies);
  });
});

describe("the harvest order", () => {
  it("mines, returns and goes back to the field until another order", () => {
    expect(deliveriesWithin(loopingScene(), 400)).toBeGreaterThanOrEqual(3);
  });

  it("stops looping the moment a stop is given and holds the harvester", () => {
    const made = loopingScene();
    runTicks(made.sim, 30);
    made.sim.submit({ type: "stop", unitIds: [made.harvester] }, PLAYER);
    runTicks(made.sim, 300);
    expect(made.sim.world.store.order[made.harvester]).toBe(Order.Hold);
    expect(stateOf(made.sim, made.harvester)).toBe(HarvestState.Idle);
  });

  it("ends with an idle harvester when the field it works runs out", () => {
    const made = scene(30);
    order(made.sim, [made.harvester]);
    runTicks(made.sim, 300);
    expect(made.sim.world.grid.glint(FIELD.x, FIELD.y)).toBe(0);
    expect(standsIdle(made.sim, made.harvester)).toBe(true);
    expect(cargoOf(made.sim, made.harvester)).toBe(0);
    expect(suppliesOf(made.sim)).toBe(100 + 30 * CREDITS_PER_UNIT);
  });
});

describe("the harvest loop flag", () => {
  it("is set by the harvest order and cleared by every other order to the harvester", () => {
    const { sim, harvester } = loopingScene();
    const { loops } = sim.world.store;
    sim.step();
    expect(loops[harvester]).toBe(1);
    for (const command of [
      { type: "move", x: 2, y: 12 },
      { type: "attackMove", x: 2, y: 12 },
      { type: "stop" },
      { type: "holdPosition" },
    ] as const) {
      order(sim, [harvester]);
      sim.step();
      sim.submit({ ...command, unitIds: [harvester] }, PLAYER);
      sim.step();
      expect(loops[harvester]).toBe(0);
    }
  });

  it("is cleared when a loop ends by itself on an exhausted field", () => {
    const made = scene(30);
    order(made.sim, [made.harvester]);
    runTicks(made.sim, 300);
    expect(made.sim.world.store.loops[made.harvester]).toBe(0);
  });
});

describe("a looping harvester a lifter carries", () => {
  function liftedLoopingScene(): Scene {
    const sim = withLifter(makeEconomySim());
    sim.world.grid.setGlint(FIELD.x, FIELD.y, 1000);
    const harvester = spawnAt(sim, HARVESTER_DEF, PLAYER, [2, 2]);
    const refinery = spawnAt(sim, REFINERY_DEF, PLAYER, [10, 2]);
    const made = { sim, harvester, refinery };
    order(sim, [harvester]);
    stepUntilState(made, HarvestState.ToGlint);
    return made;
  }

  it("is set down, unloads, and returns to the field", () => {
    const made = liftedLoopingScene();
    const { sim, harvester } = made;
    const lifter = spawnAt(sim, LIFTER_DEF, PLAYER, [2, 3]);
    sim.submit({ type: "liftPickup", lifterId: lifter, targetId: harvester }, PLAYER);
    runTicks(sim, 20);
    expect(sim.world.store.carriedBy[harvester]).toBeGreaterThanOrEqual(0);
    sim.submit({ type: "liftDrop", lifterId: lifter, x: 4, y: 4 }, PLAYER);
    runTicks(sim, 20);
    expect(sim.world.store.carriedBy[harvester]).toBe(-1);
    expect(deliveriesWithin(made, 400)).toBeGreaterThanOrEqual(2);
    expect(sim.world.store.loops[harvester]).toBe(1);
  });
});

describe("returnCargo", () => {
  it("unloads a part-loaded miner and then leaves it idle at the refinery", () => {
    const made = loopingScene();
    minedSome(made);
    const carried = cargoOf(made.sim, made.harvester);
    const before = suppliesOf(made.sim);
    made.sim.submit({ type: "returnCargo", unitIds: [made.harvester] }, PLAYER);
    runTicks(made.sim, 200);
    expect(suppliesOf(made.sim)).toBe(before + carried * CREDITS_PER_UNIT);
    expect(cargoOf(made.sim, made.harvester)).toBe(0);
    expect(standsIdle(made.sim, made.harvester)).toBe(true);
  });

  it("docks an empty idle harvester and leaves it idle", () => {
    const { sim, harvester } = scene();
    sim.submit({ type: "returnCargo", unitIds: [harvester] }, PLAYER);
    runTicks(sim, 200);
    expect(standsIdle(sim, harvester)).toBe(true);
    expect(suppliesOf(sim)).toBe(100);
  });

  it("idles a loaded harvester after it unloads, without a trip back", () => {
    const { sim, harvester } = scene();
    sim.world.store.cargo[harvester] = CAPACITY;
    sim.submit({ type: "returnCargo", unitIds: [harvester] }, PLAYER);
    runTicks(sim, 300);
    expect(standsIdle(sim, harvester)).toBe(true);
    expect(suppliesOf(sim)).toBe(100 + CAPACITY * CREDITS_PER_UNIT);
  });

  it("is overridden by a harvest order given before the unload ends", () => {
    const made = scene();
    made.sim.world.store.cargo[made.harvester] = CAPACITY;
    made.sim.submit({ type: "returnCargo", unitIds: [made.harvester] }, PLAYER);
    runTicks(made.sim, 3);
    order(made.sim, [made.harvester]);
    expect(deliveriesWithin(made, 400)).toBeGreaterThanOrEqual(2);
  });

  it("is overridden by a harvest order given while the harvester is unloading", () => {
    const made = scene();
    made.sim.world.store.cargo[made.harvester] = CAPACITY;
    made.sim.submit({ type: "returnCargo", unitIds: [made.harvester] }, PLAYER);
    stepUntilState(made, HarvestState.Unloading);
    order(made.sim, [made.harvester]);
    expect(deliveriesWithin(made, 400)).toBeGreaterThanOrEqual(2);
  });

  it("ends the loop of a harvester that was unloading when it was given", () => {
    const made = scene();
    made.sim.world.store.cargo[made.harvester] = CAPACITY;
    order(made.sim, [made.harvester]);
    stepUntilState(made, HarvestState.Unloading);
    made.sim.submit({ type: "returnCargo", unitIds: [made.harvester] }, PLAYER);
    runTicks(made.sim, 300);
    expect(standsIdle(made.sim, made.harvester)).toBe(true);
  });
});
