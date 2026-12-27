import { describe, expect, it } from "vitest";
import type { Sim } from "../../src/sim/tick";
import { DEFS, liftRig, rejections, spawn, stepTimes } from "./support/lifterFixture";

interface Pair {
  sim: Sim;
  west: number;
  east: number;
  westCargo: number;
  eastCargo: number;
}

function twoLiftersCarrying(): Pair {
  const sim = liftRig();
  const west = spawn(sim, DEFS.lifter, 3, 3);
  const east = spawn(sim, DEFS.lifter, 11, 8);
  const westCargo = spawn(sim, DEFS.tank, 3, 3);
  const eastCargo = spawn(sim, DEFS.harvester, 11, 8);
  sim.submit({ type: "liftPickup", lifterId: west, targetId: westCargo }, 0);
  sim.submit({ type: "liftPickup", lifterId: east, targetId: eastCargo }, 0);
  sim.step();
  return { sim, west, east, westCargo, eastCargo };
}

describe("two lifters carrying at once", () => {
  it("makes each cargo follow its own lifter", () => {
    const { sim, west, east, westCargo, eastCargo } = twoLiftersCarrying();
    sim.submit({ type: "move", unitIds: [west], x: 6, y: 3 }, 0);
    sim.submit({ type: "move", unitIds: [east], x: 11, y: 2 }, 0);
    stepTimes(sim, 12);
    const { x, y } = sim.world.store;
    expect([x[westCargo], y[westCargo]]).toEqual([x[west], y[west]]);
    expect([x[eastCargo], y[eastCargo]]).toEqual([x[east], y[east]]);
    expect(x[west]).not.toBe(x[east]);
  });

  it("leaves the other lifter's cargo aboard when one drops", () => {
    const { sim, west, east, westCargo, eastCargo } = twoLiftersCarrying();
    sim.submit({ type: "liftDrop", lifterId: west, x: 3, y: 3 }, 0);
    sim.step();
    expect(sim.world.store.carriedBy[westCargo]).toBe(-1);
    expect(sim.world.store.carriedBy[eastCargo]).toBe(east);
  });

  it("counts only a lifter's own cargo against its capacity", () => {
    const { sim, west } = twoLiftersCarrying();
    const spare = spawn(sim, DEFS.tank, 3, 3);
    sim.submit({ type: "liftPickup", lifterId: west, targetId: spare }, 0);
    expect(rejections(sim.step())).toEqual(["overCapacity"]);
    const hauler = spawn(sim, DEFS.hauler, 7, 7);
    const load = spawn(sim, DEFS.tank, 7, 7);
    sim.submit({ type: "liftPickup", lifterId: hauler, targetId: load }, 0);
    expect(rejections(sim.step())).toEqual([]);
  });
});
