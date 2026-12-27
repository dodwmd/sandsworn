import { describe, expect, it } from "vitest";
import { ONE, fromInt } from "../../src/sim/fixed";
import { Order } from "../../src/sim/orderState";
import type { Sim } from "../../src/sim/tick";
import { despawnEntity } from "../../src/sim/world";
import { DEFS, liftRig, pickupScene, spawn, spawnEnemy, stepTimes } from "./support/lifterFixture";

describe("a pickup whose target slot was reused", () => {
  function reusedSlot(spawnReplacement: (sim: Sim) => number): {
    sim: Sim;
    lifter: number;
    reused: number;
    tank: number;
  } {
    const { sim, lifter, tank } = pickupScene();
    sim.submit({ type: "liftPickup", lifterId: lifter, targetId: tank }, 0);
    sim.step();
    despawnEntity(sim.world, tank);
    const reused = spawnReplacement(sim);
    return { sim, lifter, reused, tank };
  }

  it.each([
    ["an enemy tank", (sim: Sim) => spawnEnemy(sim, DEFS.tank, 9, 5)],
    ["own infantry", (sim: Sim) => spawn(sim, DEFS.grunt, 9, 5)],
    ["a different own tank", (sim: Sim) => spawn(sim, DEFS.tank, 9, 5)],
    ["an own structure", (sim: Sim) => spawn(sim, DEFS.hut, 9, 5)],
  ])("never lifts %s that took over the target's slot", (_label, replacement) => {
    const { sim, lifter, reused, tank } = reusedSlot(replacement);
    expect(reused).toBe(tank);
    const events = stepTimes(sim, 20);
    expect(sim.world.store.carriedBy[reused]).toBe(-1);
    expect(events.filter((event) => event.type === "unitLifted")).toEqual([]);
    expect(sim.world.store.order[lifter]).toBe(Order.Idle);
  });

  it("still lifts the original target when nothing was reused", () => {
    const { sim, lifter, tank } = pickupScene();
    sim.submit({ type: "liftPickup", lifterId: lifter, targetId: tank }, 0);
    stepTimes(sim, 8);
    expect(sim.world.store.carriedBy[tank]).toBe(lifter);
  });

  it("ends when the target changes owner or class in place", () => {
    const first = pickupScene();
    first.sim.submit({ type: "liftPickup", lifterId: first.lifter, targetId: first.tank }, 0);
    first.sim.step();
    first.sim.world.store.owner[first.tank] = 1;
    stepTimes(first.sim, 8);
    expect(first.sim.world.store.carriedBy[first.tank]).toBe(-1);
    const second = pickupScene();
    second.sim.submit({ type: "liftPickup", lifterId: second.lifter, targetId: second.tank }, 0);
    second.sim.step();
    second.sim.world.store.def[second.tank] = DEFS.grunt;
    stepTimes(second.sim, 8);
    expect(second.sim.world.store.carriedBy[second.tank]).toBe(-1);
  });
});

describe("a pickup whose target slot changed", () => {
  it("ends when the slot now holds a structure", () => {
    const { sim, lifter, tank } = pickupScene();
    sim.submit({ type: "liftPickup", lifterId: lifter, targetId: tank }, 0);
    sim.step();
    const hut = spawn(sim, DEFS.hut, 5, 5);
    sim.world.store.targetId[lifter] = hut;
    stepTimes(sim, 3);
    expect(sim.world.store.order[lifter]).toBe(Order.Idle);
    expect(sim.world.store.targetId[lifter]).toBe(-1);
    expect(sim.world.store.carriedBy[hut]).toBe(-1);
  });

  it("ends when another lifter picked the target up first", () => {
    const { sim, lifter, tank } = pickupScene();
    const quick = spawn(sim, DEFS.hauler, 9, 5);
    sim.submit({ type: "liftPickup", lifterId: lifter, targetId: tank }, 0);
    sim.step();
    sim.submit({ type: "liftPickup", lifterId: quick, targetId: tank }, 0);
    stepTimes(sim, 12);
    expect(sim.world.store.carriedBy[tank]).toBe(quick);
    expect(sim.world.store.order[lifter]).toBe(Order.Idle);
  });

  it("ends when the target is the lifter itself", () => {
    const { sim, lifter } = pickupScene();
    sim.world.store.order[lifter] = Order.Pickup;
    sim.world.store.targetId[lifter] = lifter;
    sim.step();
    expect(sim.world.store.order[lifter]).toBe(Order.Idle);
    expect(sim.world.store.carriedBy[lifter]).toBe(-1);
  });
});

describe("lifting a target in detail", () => {
  it("lifts a target whose slot was used before", () => {
    const sim = liftRig();
    const spare = [spawn(sim, DEFS.tank, 1, 1), spawn(sim, DEFS.tank, 2, 1)];
    for (const id of spare) despawnEntity(sim.world, id);
    const lifter = spawn(sim, DEFS.lifter, 2, 3);
    const tank = spawn(sim, DEFS.tank, 9, 5);
    expect(sim.world.store.gen[tank]).toBeGreaterThan(0);
    sim.submit({ type: "liftPickup", lifterId: lifter, targetId: tank }, 0);
    stepTimes(sim, 8);
    expect(sim.world.store.carriedBy[tank]).toBe(lifter);
  });

  it("snaps the lifter to the tile of a target standing between tiles", () => {
    const { sim, lifter, tank } = pickupScene();
    sim.world.store.x[tank] = fromInt(9) + ONE / 4;
    sim.world.store.y[tank] = fromInt(5) + ONE / 3;
    sim.submit({ type: "liftPickup", lifterId: lifter, targetId: tank }, 0);
    stepTimes(sim, 8);
    expect(sim.world.store.carriedBy[tank]).toBe(lifter);
    expect(sim.world.store.x[lifter]).toBe(fromInt(9));
    expect(sim.world.store.y[lifter]).toBe(fromInt(5));
  });

  it.each([
    ["x", fromInt(4) + ONE / 2 + 1, fromInt(3)],
    ["y", fromInt(2), fromInt(5) + ONE / 2 + 1],
  ])("does not lift while a gap of one tile and a hair remains on %s", (_axis, x, y) => {
    const sim = liftRig();
    const lifter = spawn(sim, DEFS.lifter, 2, 3);
    const tank = spawn(sim, DEFS.tank, 2, 3);
    sim.world.store.x[tank] = x;
    sim.world.store.y[tank] = y;
    sim.submit({ type: "liftPickup", lifterId: lifter, targetId: tank }, 0);
    sim.step();
    expect(sim.world.store.carriedBy[tank]).toBe(-1);
    sim.step();
    expect(sim.world.store.carriedBy[tank]).toBe(lifter);
  });

  it("lifts a target whose generation differs from the lifter's and clears the stored one", () => {
    const sim = liftRig();
    const lifter = spawn(sim, DEFS.lifter, 2, 3);
    for (let churn = 0; churn < 2; churn++) {
      despawnEntity(sim.world, spawn(sim, DEFS.grunt, 1, 1));
    }
    const tank = spawn(sim, DEFS.tank, 9, 5);
    expect(sim.world.store.gen[tank]).toBe(2);
    expect(sim.world.store.gen[lifter]).toBe(0);
    sim.submit({ type: "liftPickup", lifterId: lifter, targetId: tank }, 0);
    stepTimes(sim, 8);
    expect(sim.world.store.carriedBy[tank]).toBe(lifter);
    expect(sim.world.store.targetGen[lifter]).toBe(0);
  });

  it("rounds the snap down: a target three quarters into a tile snaps to that tile", () => {
    const { sim, lifter, tank } = pickupScene();
    sim.world.store.x[tank] = fromInt(9) + (ONE * 3) / 4;
    sim.submit({ type: "liftPickup", lifterId: lifter, targetId: tank }, 0);
    stepTimes(sim, 8);
    expect(sim.world.store.x[lifter]).toBe(fromInt(9));
  });
});
