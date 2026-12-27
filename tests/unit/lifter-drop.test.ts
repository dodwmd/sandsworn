import { describe, expect, it } from "vitest";
import { fromInt, toInt } from "../../src/sim/fixed";
import type { Sim } from "../../src/sim/tick";
import { Order, Stepping } from "../../src/sim/orderState";
import {
  DEFS,
  carryingScene,
  liftRig,
  rejections,
  spawn,
  stepTimes,
} from "./support/lifterFixture";

const DROP_TICKS = 4;

function cellOf(sim: Sim, id: number): number[] {
  return [toInt(sim.world.store.x[id]), toInt(sim.world.store.y[id])];
}

describe("liftDrop", () => {
  it("flies to the cell and sets the unit down on rock on the exact tick", () => {
    const { sim, lifter, tank } = carryingScene([[13, 9]]);
    sim.submit({ type: "liftDrop", lifterId: lifter, x: 13, y: 9 }, 0);
    stepTimes(sim, DROP_TICKS - 1);
    expect(sim.world.store.carriedBy[tank]).toBe(lifter);
    const events = sim.step();
    expect(sim.world.store.carriedBy[tank]).toBe(-1);
    expect(events).toContainEqual({ type: "unitDropped", id: tank, x: 13, y: 9 });
    expect(sim.world.store.x[tank]).toBe(fromInt(13));
    expect(sim.world.store.y[tank]).toBe(fromInt(9));
    expect(sim.world.store.order[lifter]).toBe(Order.Idle);
    expect(sim.world.grid.isSafe(13, 9)).toBe(true);
  });

  it("drops on sand as well", () => {
    const { sim, lifter, tank } = carryingScene();
    sim.submit({ type: "liftDrop", lifterId: lifter, x: 13, y: 9 }, 0);
    stepTimes(sim, DROP_TICKS);
    expect(sim.world.store.carriedBy[tank]).toBe(-1);
    expect(sim.world.grid.isSafe(13, 9)).toBe(false);
  });

  it("keeps the unit in the air above the lifter until the drop", () => {
    const { sim, lifter, tank } = carryingScene();
    sim.submit({ type: "liftDrop", lifterId: lifter, x: 13, y: 9 }, 0);
    stepTimes(sim, 2);
    expect(cellOf(sim, tank)).toEqual(cellOf(sim, lifter));
    expect(cellOf(sim, lifter)).toEqual([11, 8]);
  });

  it("drops on the nearest free cell when the target cell is taken", () => {
    const { sim, lifter, tank } = carryingScene();
    spawn(sim, DEFS.grunt, 13, 9);
    sim.submit({ type: "liftDrop", lifterId: lifter, x: 13, y: 9 }, 0);
    stepTimes(sim, DROP_TICKS);
    expect(cellOf(sim, tank)).toEqual([12, 8]);
  });

  it("redirects a drop aimed at any tile of a multi-tile structure", () => {
    const { sim, lifter, tank } = carryingScene();
    spawn(sim, DEFS.fort, 6, 6);
    sim.submit({ type: "liftDrop", lifterId: lifter, x: 7, y: 7 }, 0);
    stepTimes(sim, DROP_TICKS);
    expect(cellOf(sim, tank)).toEqual([8, 6]);
  });

  it("searches beyond the first ring when the cells around the target are all taken", () => {
    const { sim, lifter, tank } = carryingScene();
    for (let dy = -1; dy <= 1; dy++) {
      for (let dx = -1; dx <= 1; dx++) spawn(sim, DEFS.grunt, 13 + dx, 9 + dy);
    }
    sim.submit({ type: "liftDrop", lifterId: lifter, x: 13, y: 9 }, 0);
    stepTimes(sim, DROP_TICKS);
    expect(cellOf(sim, tank)).toEqual([11, 7]);
  });

  it("drops two units from a hauler on distinct cells", () => {
    const sim = liftRig();
    const hauler = spawn(sim, DEFS.hauler, 5, 5);
    const first = spawn(sim, DEFS.tank, 5, 5);
    const second = spawn(sim, DEFS.harvester, 5, 5);
    for (const targetId of [first, second]) {
      sim.submit({ type: "liftPickup", lifterId: hauler, targetId }, 0);
      sim.step();
    }
    sim.submit({ type: "liftDrop", lifterId: hauler, x: 5, y: 5 }, 0);
    const events = sim.step();
    expect([first, second].map((id) => cellOf(sim, id))).toEqual([
      [5, 5],
      [4, 4],
    ]);
    expect(events.filter((event) => event.type === "unitDropped")).toHaveLength(2);
  });

  it("is cancelled by a stop command", () => {
    const { sim, lifter, tank } = carryingScene();
    sim.submit({ type: "liftDrop", lifterId: lifter, x: 13, y: 9 }, 0);
    sim.step();
    sim.submit({ type: "stop", unitIds: [lifter] }, 0);
    stepTimes(sim, 8);
    expect(sim.world.store.carriedBy[tank]).toBe(lifter);
  });
});

describe("liftDrop on a crowded map", () => {
  it("keeps carrying and keeps trying while no cell is free", () => {
    const { sim, lifter, tank } = carryingScene();
    const crowd: number[] = [];
    for (let y = 0; y < 12; y++) {
      for (let x = 0; x < 16; x++) crowd.push(spawn(sim, DEFS.grunt, x, y));
    }
    sim.submit({ type: "liftDrop", lifterId: lifter, x: 8, y: 5 }, 0);
    const events = stepTimes(sim, 3);
    expect(events.filter((event) => event.type === "unitDropped")).toEqual([]);
    expect(sim.world.store.carriedBy[tank]).toBe(lifter);
    expect(sim.world.store.order[lifter]).toBe(Order.Drop);
    sim.world.store.free(crowd[8 + 5 * 16]);
    expect(stepTimes(sim, 1)).toContainEqual({ type: "unitDropped", id: tank, x: 8, y: 5 });
  });
});

describe("liftDrop rejections", () => {
  it("rejects a drop when nothing is carried", () => {
    const sim = liftRig();
    const lifter = spawn(sim, DEFS.lifter, 2, 2);
    sim.submit({ type: "liftDrop", lifterId: lifter, x: 5, y: 5 }, 0);
    expect(rejections(sim.step())).toEqual(["notCarrying"]);
    expect(sim.world.store.order[lifter]).toBe(Order.Idle);
    expect(sim.log).toEqual([]);
  });

  it("rejects a drop ordered to a non-lifter", () => {
    const sim = liftRig();
    const tank = spawn(sim, DEFS.tank, 2, 2);
    sim.submit({ type: "liftDrop", lifterId: tank, x: 5, y: 5 }, 0);
    expect(rejections(sim.step())).toEqual(["notAllowed"]);
  });

  it("rejects a drop outside the map as invalidTile", () => {
    const { sim, lifter } = carryingScene();
    sim.submit({ type: "liftDrop", lifterId: lifter, x: 16, y: 5 }, 0);
    expect(rejections(sim.step())).toEqual(["invalidTile"]);
    sim.submit({ type: "liftDrop", lifterId: lifter, x: 5, y: 12 }, 0);
    expect(rejections(sim.step())).toEqual(["invalidTile"]);
  });
});

describe("liftDrop and a walker stepping into the drop cell", () => {
  function expectArrivingOnDropTick(sim: Sim, walker: number, state: number): void {
    expect(sim.world.store.stepping[walker]).toBe(state);
    expect(sim.world.paths.next(walker)).toEqual({ x: 13, y: 5 });
  }

  it("does not set the cargo down on the tile the walker is arriving on", () => {
    const { sim, lifter, tank } = carryingScene();
    const walker = spawn(sim, DEFS.tank, 12, 5);
    sim.submit({ type: "liftDrop", lifterId: lifter, x: 13, y: 5 }, 0);
    stepTimes(sim, 3);
    sim.submit({ type: "move", unitIds: [walker], x: 13, y: 5 }, 0);
    sim.step();
    expect(sim.world.store.carriedBy[tank]).toBe(-1);
    expectArrivingOnDropTick(sim, walker, Stepping.Moving);
    stepTimes(sim, 8);
    expect(cellOf(sim, walker)).toEqual([13, 5]);
    expect(cellOf(sim, tank)).not.toEqual([13, 5]);
  });

  it("does the same for a walker re-ordered mid-step, which still arrives on its step target", () => {
    const { sim, lifter, tank } = carryingScene();
    const walker = spawn(sim, DEFS.harvester, 12, 5);
    sim.submit({ type: "liftDrop", lifterId: lifter, x: 13, y: 5 }, 0);
    sim.step();
    sim.submit({ type: "move", unitIds: [walker], x: 13, y: 5 }, 0);
    stepTimes(sim, 2);
    sim.submit({ type: "move", unitIds: [walker], x: 13, y: 5 }, 0);
    sim.step();
    expect(sim.world.store.carriedBy[tank]).toBe(-1);
    expectArrivingOnDropTick(sim, walker, Stepping.ThenReplan);
    stepTimes(sim, 40);
    expect(cellOf(sim, walker)).toEqual([13, 5]);
    expect(cellOf(sim, tank)).not.toEqual([13, 5]);
  });
});
