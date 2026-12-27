import { describe, expect, it } from "vitest";
import { fromInt, toInt } from "../../src/sim/fixed";
import { liftEntryOf } from "../../src/sim/liftTable";
import { Order } from "../../src/sim/orderState";
import type { Sim } from "../../src/sim/tick";
import { despawnEntity } from "../../src/sim/world";
import {
  DEFS,
  LIFTER_SPEED,
  LIFT_TABLE,
  liftRig,
  rejections,
  spawn,
  spawnEnemy,
  stepTimes,
} from "./support/lifterFixture";

const PICKUP_TICKS = 4;

interface Scene {
  sim: Sim;
  lifter: number;
  tank: number;
}

function pickupScene(): Scene {
  const sim = liftRig();
  const lifter = spawn(sim, DEFS.lifter, 2, 3);
  const tank = spawn(sim, DEFS.tank, 9, 5);
  return { sim, lifter, tank };
}

function carryingScene(): Scene {
  const sim = liftRig();
  const lifter = spawn(sim, DEFS.lifter, 8, 5);
  const tank = spawn(sim, DEFS.tank, 8, 5);
  sim.submit({ type: "liftPickup", lifterId: lifter, targetId: tank }, 0);
  sim.step();
  return { sim, lifter, tank };
}

describe("liftPickup", () => {
  it("flies to the target and lifts it on the exact tick it comes within one tile", () => {
    const { sim, lifter, tank } = pickupScene();
    sim.submit({ type: "liftPickup", lifterId: lifter, targetId: tank }, 0);
    stepTimes(sim, PICKUP_TICKS - 1);
    expect(sim.world.store.carriedBy[tank]).toBe(-1);
    expect(sim.world.store.x[lifter]).toBe(fromInt(2) + 3 * LIFTER_SPEED);
    const events = sim.step();
    expect(sim.world.store.carriedBy[tank]).toBe(lifter);
    expect(events).toContainEqual({ type: "unitLifted", id: tank, lifterId: lifter });
    expect(sim.world.store.order[lifter]).toBe(Order.Idle);
  });

  it("flies away from the target direction in steps of its speed on every axis", () => {
    const sim = liftRig();
    const lifter = spawn(sim, DEFS.lifter, 13, 9);
    const tank = spawn(sim, DEFS.tank, 4, 2);
    sim.submit({ type: "liftPickup", lifterId: lifter, targetId: tank }, 0);
    sim.step();
    expect(sim.world.store.x[lifter]).toBe(fromInt(13) - LIFTER_SPEED);
    expect(sim.world.store.y[lifter]).toBe(fromInt(9) - LIFTER_SPEED);
  });

  it("lifts when exactly one tile remains on the y axis", () => {
    const sim = liftRig();
    const lifter = spawn(sim, DEFS.lifter, 2, 3);
    const tank = spawn(sim, DEFS.tank, 2, 7);
    sim.submit({ type: "liftPickup", lifterId: lifter, targetId: tank }, 0);
    stepTimes(sim, 2);
    expect(sim.world.store.carriedBy[tank]).toBe(lifter);
  });

  it("drops a path the lifted unit was following", () => {
    const sim = liftRig();
    const lifter = spawn(sim, DEFS.lifter, 4, 4);
    const tank = spawn(sim, DEFS.tank, 4, 4);
    sim.submit({ type: "move", unitIds: [tank], x: 4, y: 9 }, 0);
    sim.step();
    expect(sim.world.paths.has(tank)).toBe(true);
    sim.submit({ type: "liftPickup", lifterId: lifter, targetId: tank }, 0);
    sim.step();
    expect(sim.world.paths.has(tank)).toBe(false);
  });

  it("flies each axis independently and stops on the target row", () => {
    const { sim, lifter, tank } = pickupScene();
    sim.submit({ type: "liftPickup", lifterId: lifter, targetId: tank }, 0);
    stepTimes(sim, 2);
    expect(sim.world.store.y[lifter]).toBe(fromInt(5));
  });

  it("carries the unit along with the lifter", () => {
    const { sim, lifter, tank } = carryingScene();
    sim.submit({ type: "move", unitIds: [lifter], x: 12, y: 8 }, 0);
    stepTimes(sim, 3);
    const { x, y, order } = sim.world.store;
    expect(x[tank]).toBe(x[lifter]);
    expect(y[tank]).toBe(y[lifter]);
    expect(order[tank]).toBe(Order.Idle);
    expect(x[lifter]).toBeGreaterThan(fromInt(8));
  });

  it.each([
    ["move", { type: "move", unitIds: [0], x: 1, y: 1 }],
    ["stop", { type: "stop", unitIds: [0] }],
    ["holdPosition", { type: "holdPosition", unitIds: [0] }],
  ] as const)("rejects a %s command to a carried unit and logs nothing", (_name, command) => {
    const { sim, tank } = carryingScene();
    sim.submit({ ...command, unitIds: [tank] }, 0);
    expect(rejections(sim.step())).toEqual(["invalidTarget"]);
    expect(sim.log.filter((entry) => entry.command.type !== "liftPickup")).toEqual([]);
    expect(sim.world.store.order[tank]).toBe(Order.Idle);
  });

  it("accepts commands to a unit again once it is set down", () => {
    const { sim, lifter, tank } = carryingScene();
    sim.submit({ type: "liftDrop", lifterId: lifter, x: 8, y: 5 }, 0);
    sim.step();
    sim.submit({ type: "move", unitIds: [tank], x: 1, y: 1 }, 0);
    expect(rejections(sim.step())).toEqual([]);
  });

  it("snaps the lifter to the target's tile when it lifts, so a later move starts on the grid", () => {
    const { sim, lifter, tank } = pickupScene();
    sim.submit({ type: "liftPickup", lifterId: lifter, targetId: tank }, 0);
    stepTimes(sim, PICKUP_TICKS);
    expect(sim.world.store.x[lifter]).toBe(fromInt(9));
    expect(sim.world.store.y[lifter]).toBe(fromInt(5));
    expect(sim.world.store.x[tank]).toBe(fromInt(9));
  });

  it("lifts a harvester", () => {
    const sim = liftRig();
    const lifter = spawn(sim, DEFS.lifter, 3, 3);
    const harvester = spawn(sim, DEFS.harvester, 3, 3);
    sim.submit({ type: "liftPickup", lifterId: lifter, targetId: harvester }, 0);
    sim.step();
    expect(sim.world.store.carriedBy[harvester]).toBe(lifter);
  });

  it("chases a target that moves", () => {
    const { sim, lifter, tank } = pickupScene();
    sim.submit({ type: "move", unitIds: [tank], x: 9, y: 10 }, 0);
    sim.submit({ type: "liftPickup", lifterId: lifter, targetId: tank }, 0);
    stepTimes(sim, 12);
    expect(sim.world.store.carriedBy[tank]).toBe(lifter);
    expect(toInt(sim.world.store.y[lifter])).toBeGreaterThan(5);
  });

  it("cancels the mission when the target disappears", () => {
    const { sim, lifter, tank } = pickupScene();
    sim.submit({ type: "liftPickup", lifterId: lifter, targetId: tank }, 0);
    sim.step();
    despawnEntity(sim.world, tank);
    sim.step();
    expect(sim.world.store.order[lifter]).toBe(Order.Idle);
  });

  it("is cancelled by a stop command", () => {
    const { sim, lifter, tank } = pickupScene();
    sim.submit({ type: "liftPickup", lifterId: lifter, targetId: tank }, 0);
    sim.step();
    sim.submit({ type: "stop", unitIds: [lifter] }, 0);
    stepTimes(sim, 8);
    expect(sim.world.store.carriedBy[tank]).toBe(-1);
  });

  it("waits for the lifter to finish its current ground step before flying", () => {
    const { sim, lifter, tank } = pickupScene();
    sim.submit({ type: "move", unitIds: [lifter], x: 2, y: 9 }, 0);
    sim.step();
    sim.submit({ type: "liftPickup", lifterId: lifter, targetId: tank }, 0);
    stepTimes(sim, 12);
    expect(sim.world.store.carriedBy[tank]).toBe(lifter);
  });
});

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

describe("liftEntryOf", () => {
  it.each([-1, 9])("throws for def %i outside the table", (def) => {
    expect(() => liftEntryOf(LIFT_TABLE, def)).toThrow(RangeError);
  });

  it("reads capacity and carriability by def", () => {
    expect(liftEntryOf(LIFT_TABLE, DEFS.hauler)).toEqual({ capacity: 2, carriable: false });
    expect(liftEntryOf(LIFT_TABLE, DEFS.harvester)).toEqual({ capacity: 0, carriable: true });
    expect(liftEntryOf(LIFT_TABLE, DEFS.hut)).toEqual({ capacity: 0, carriable: false });
  });
});

describe("liftPickup rejections", () => {
  function rejectedWith(lifterDef: number, targetDef: number): string[] {
    const sim = liftRig();
    const lifterId = spawn(sim, lifterDef, 1, 1);
    const targetId = spawn(sim, targetDef, 4, 4);
    sim.submit({ type: "liftPickup", lifterId, targetId }, 0);
    const reasons = rejections(sim.step());
    expect(sim.world.store.order[lifterId]).toBe(Order.Idle);
    expect(sim.log).toEqual([]);
    return reasons;
  }

  it.each([
    ["a ground unit", DEFS.tank],
    ["a structure", DEFS.hut],
  ])("rejects %s as the lifter with notAllowed", (_label, lifterDef) => {
    expect(rejectedWith(lifterDef, DEFS.harvester)).toEqual(["notAllowed"]);
  });

  it.each([
    ["infantry", DEFS.grunt],
    ["another aircraft", DEFS.hauler],
    ["a structure", DEFS.hut],
  ])("rejects %s as a target", (_label, targetDef) => {
    expect(rejectedWith(DEFS.lifter, targetDef)).toEqual(["invalidTarget"]);
  });

  it("rejects a unit that is already carried", () => {
    const { sim, lifter, tank } = carryingScene();
    const second = spawn(sim, DEFS.hauler, 3, 3);
    sim.submit({ type: "liftPickup", lifterId: second, targetId: tank }, 0);
    expect(rejections(sim.step())).toEqual(["invalidTarget"]);
    expect(sim.world.store.carriedBy[tank]).toBe(lifter);
  });

  it("rejects a lifter at capacity", () => {
    const { sim, lifter } = carryingScene();
    const spare = spawn(sim, DEFS.tank, 8, 5);
    sim.submit({ type: "liftPickup", lifterId: lifter, targetId: spare }, 0);
    expect(rejections(sim.step())).toEqual(["overCapacity"]);
  });

  it("accepts a second unit within capacity two and rejects a third", () => {
    const sim = liftRig();
    const hauler = spawn(sim, DEFS.hauler, 5, 5);
    const loads = [DEFS.tank, DEFS.harvester, DEFS.tank].map((def) => spawn(sim, def, 5, 5));
    const verdicts = loads.map((targetId) => {
      sim.submit({ type: "liftPickup", lifterId: hauler, targetId }, 0);
      return rejections(sim.step());
    });
    expect(verdicts).toEqual([[], [], ["overCapacity"]]);
    expect(loads.map((id) => sim.world.store.carriedBy[id])).toEqual([hauler, hauler, -1]);
  });

  it("replaces a pending pickup with the newest one", () => {
    const sim = liftRig();
    const lifter = spawn(sim, DEFS.lifter, 1, 1);
    const near = spawn(sim, DEFS.tank, 6, 6);
    const other = spawn(sim, DEFS.tank, 2, 1);
    sim.submit({ type: "liftPickup", lifterId: lifter, targetId: near }, 0);
    sim.submit({ type: "liftPickup", lifterId: lifter, targetId: other }, 0);
    expect(rejections(sim.step())).toEqual([]);
    stepTimes(sim, 12);
    expect(sim.world.store.carriedBy[other]).toBe(lifter);
    expect(sim.world.store.carriedBy[near]).toBe(-1);
  });

  it("rejects picking up itself", () => {
    const sim = liftRig();
    const lifter = spawn(sim, DEFS.lifter, 1, 1);
    sim.submit({ type: "liftPickup", lifterId: lifter, targetId: lifter }, 0);
    expect(rejections(sim.step())).toEqual(["invalidTarget"]);
  });
});

describe("carrier death", () => {
  it("destroys the cargo when the lifter is destroyed", () => {
    const { sim, lifter, tank } = carryingScene();
    despawnEntity(sim.world, lifter);
    expect(sim.world.store.isAlive(tank)).toBe(false);
    expect(sim.step()).toContainEqual({ type: "unitDied", id: tank });
  });

  it("leaves the cargo of another lifter alone", () => {
    const { sim, tank } = carryingScene();
    const other = spawn(sim, DEFS.lifter, 1, 1);
    despawnEntity(sim.world, other);
    expect(sim.world.store.isAlive(tank)).toBe(true);
  });

  it("gives a reused slot no carried-by link", () => {
    const { sim, lifter, tank } = carryingScene();
    despawnEntity(sim.world, lifter);
    const reused = [spawn(sim, DEFS.tank, 1, 1), spawn(sim, DEFS.tank, 2, 2)];
    expect(new Set(reused)).toEqual(new Set([lifter, tank]));
    expect(reused.map((id) => sim.world.store.carriedBy[id])).toEqual([-1, -1]);
  });
});
