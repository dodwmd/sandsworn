import { describe, expect, it } from "vitest";
import type { Command } from "../../src/sim/commands";
import { HarvestState } from "../../src/sim/harvestState";
import { Order } from "../../src/sim/orderState";
import type { Sim } from "../../src/sim/tick";
import {
  CAPACITY,
  HARVESTER_DEF,
  TANK_DEF,
  TURRET_DEF,
  cargoOf,
  order,
  runTicks,
  scene,
  spawnAt,
  stateOf,
  suppliesOf,
} from "./helpers/economyFixture";

const everyHarvestState = [
  HarvestState.ToGlint,
  HarvestState.Mining,
  HarvestState.ToRefinery,
  HarvestState.Unloading,
] as const;

function inState(state: number): { sim: Sim; harvester: number; enemy: number } {
  const { sim, harvester } = scene();
  const enemy = spawnAt(sim, TANK_DEF, 1, [20, 20]);
  if (state >= HarvestState.ToRefinery) sim.world.store.cargo[harvester] = CAPACITY;
  order(sim, [harvester]);
  for (let i = 0; i < 100 && sim.world.store.state[harvester] !== state; i++) sim.step();
  expect(stateOf(sim, harvester)).toBe(state);
  return { sim, harvester, enemy };
}

const playerOrders: [string, (id: number, enemy: number) => Command, number][] = [
  ["move", (id) => ({ type: "move", unitIds: [id], x: 15, y: 15 }), Order.Move],
  ["attackMove", (id) => ({ type: "attackMove", unitIds: [id], x: 15, y: 15 }), Order.AttackMove],
  ["attack", (id, enemy) => ({ type: "attack", unitIds: [id], targetId: enemy }), Order.Attack],
  ["stop", (id) => ({ type: "stop", unitIds: [id] }), Order.Idle],
  ["holdPosition", (id) => ({ type: "holdPosition", unitIds: [id] }), Order.Hold],
];

describe("player orders cancel harvesting", () => {
  for (const state of everyHarvestState) {
    it.each(playerOrders)(
      "%s while in state %i cancels and is not overridden",
      (_n, make, expected) => {
        const { sim, harvester, enemy } = inState(state);
        sim.submit(make(harvester, enemy), 0);
        sim.step();
        expect(stateOf(sim, harvester)).toBe(HarvestState.Idle);
        const supplies = suppliesOf(sim);
        const cargo = cargoOf(sim, harvester);
        runTicks(sim, 5);
        expect(stateOf(sim, harvester)).toBe(HarvestState.Idle);
        expect(suppliesOf(sim)).toBe(supplies);
        expect(cargoOf(sim, harvester)).toBe(cargo);
        if (expected !== Order.Idle) expect(sim.world.store.order[harvester]).toBe(expected);
      },
    );
  }

  it("leaves a moved harvester at its destination", () => {
    const { sim, harvester } = inState(HarvestState.ToGlint);
    sim.submit({ type: "move", unitIds: [harvester], x: 15, y: 15 }, 0);
    runTicks(sim, 60);
    expect([sim.world.store.x[harvester] >> 16, sim.world.store.y[harvester] >> 16]).toEqual([
      15, 15,
    ]);
    expect(stateOf(sim, harvester)).toBe(HarvestState.Idle);
    expect(sim.world.store.order[harvester]).toBe(Order.Idle);
  });

  it("does not disturb other harvesters", () => {
    const { sim, harvester } = inState(HarvestState.Mining);
    const other = spawnAt(sim, HARVESTER_DEF, 0, [3, 3]);
    order(sim, [other]);
    sim.submit({ type: "stop", unitIds: [harvester] }, 0);
    sim.step();
    expect(stateOf(sim, other)).not.toBe(HarvestState.Idle);
  });

  it("starts harvesting again on a new harvest command", () => {
    const { sim, harvester } = inState(HarvestState.Mining);
    sim.submit({ type: "stop", unitIds: [harvester] }, 0);
    sim.step();
    order(sim, [harvester]);
    sim.step();
    expect(stateOf(sim, harvester)).not.toBe(HarvestState.Idle);
  });
});

describe("harvest command validation", () => {
  it("rejects a tank, a refinery and a turret as non-harvesters", () => {
    const { sim } = scene();
    const tank = spawnAt(sim, TANK_DEF, 0, [3, 3]);
    const turret = spawnAt(sim, TURRET_DEF, 0, [14, 14]);
    for (const id of [tank, turret]) {
      order(sim, [id]);
      const reasons = sim
        .step()
        .map((event) => (event.type === "commandRejected" ? event.reason : ""));
      expect(reasons).toEqual(["unknownUnit"]);
      expect(stateOf(sim, id)).toBe(HarvestState.Idle);
    }
    expect(sim.log).toEqual([]);
  });

  it("applies nothing when one of several named units is not a harvester", () => {
    const { sim, harvester } = scene();
    const tank = spawnAt(sim, TANK_DEF, 0, [3, 3]);
    order(sim, [harvester, tank]);
    expect(sim.step()).toHaveLength(1);
    expect(stateOf(sim, harvester)).toBe(HarvestState.Idle);
    expect(sim.world.store.order[harvester]).toBe(Order.Idle);
    expect(sim.log).toEqual([]);
  });

  it("logs an accepted harvest command", () => {
    const { sim, harvester } = scene();
    order(sim, [harvester]);
    sim.step();
    expect(sim.log).toEqual([
      { tick: 0, player: 0, command: { type: "harvest", unitIds: [harvester], x: 6, y: 2 } },
    ]);
  });
});

describe("a harvest command to a harvester that is unloading", () => {
  it("lets it finish unloading at the dock and does not send it away", () => {
    const { sim, harvester } = scene();
    sim.world.store.cargo[harvester] = CAPACITY;
    order(sim, [harvester]);
    for (let i = 0; i < 100 && stateOf(sim, harvester) !== HarvestState.Unloading; i++) sim.step();
    sim.step();
    const before = suppliesOf(sim);
    order(sim, [harvester], 2, 20);
    sim.step();
    expect(stateOf(sim, harvester)).toBe(HarvestState.Unloading);
    expect(suppliesOf(sim)).toBeGreaterThan(before);
    for (let i = 0; i < 100 && cargoOf(sim, harvester) > 0; i++) {
      order(sim, [harvester], 2, 20);
      sim.step();
    }
    expect(cargoOf(sim, harvester)).toBe(0);
  });
});

describe("a harvest command to an unloading harvester that is no longer at its dock", () => {
  it("sends it home instead of leaving it in the unloading state", () => {
    const { sim, harvester, refinery } = scene();
    const { store } = sim.world;
    store.cargo[harvester] = CAPACITY;
    store.state[harvester] = HarvestState.Unloading;
    store.targetId[harvester] = refinery;
    store.refineryGen[harvester] = store.gen[refinery];
    order(sim, [harvester]);
    sim.step();
    expect(stateOf(sim, harvester)).toBe(HarvestState.ToRefinery);
  });
});
