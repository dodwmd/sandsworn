import { describe, expect, it } from "vitest";
import { fromInt, toInt } from "../../src/sim/fixed";
import { Order } from "../../src/sim/orderState";
import type { Sim } from "../../src/sim/tick";
import { DEFS, LIFTER_SPEED, liftRig, spawn, stepTimes } from "./support/lifterFixture";

function cellOf(sim: Sim, id: number): number[] {
  return [toInt(sim.world.store.x[id]), toInt(sim.world.store.y[id])];
}

const FLIERS = [
  ["lifter", DEFS.lifter],
  ["scout without a lift block", DEFS.scout],
] as const;

describe("flight of every flier", () => {
  it.each(FLIERS)("a %s flies a move straight and goes idle on arrival", (_name, def) => {
    const sim = liftRig();
    const flier = spawn(sim, def, 2, 3);
    sim.submit({ type: "move", unitIds: [flier], x: 8, y: 3 }, 0);
    sim.step();
    expect(sim.world.store.x[flier]).toBe(fromInt(2) + LIFTER_SPEED);
    stepTimes(sim, 10);
    expect(cellOf(sim, flier)).toEqual([8, 3]);
    expect(sim.world.store.order[flier]).toBe(Order.Idle);
  });

  it.each(FLIERS)("a %s flies an attackMove and goes idle on arrival", (_name, def) => {
    const sim = liftRig();
    const flier = spawn(sim, def, 2, 3);
    sim.submit({ type: "attackMove", unitIds: [flier], x: 8, y: 5 }, 0);
    stepTimes(sim, 10);
    expect(cellOf(sim, flier)).toEqual([8, 5]);
    expect(sim.world.store.order[flier]).toBe(Order.Idle);
  });

  it("keeps flying until the longer y leg is covered", () => {
    const sim = liftRig();
    const flier = spawn(sim, DEFS.lifter, 2, 1);
    sim.submit({ type: "move", unitIds: [flier], x: 3, y: 10 }, 0);
    stepTimes(sim, 2);
    expect(sim.world.store.x[flier]).toBe(fromInt(3));
    expect(sim.world.store.order[flier]).toBe(Order.Move);
    stepTimes(sim, 10);
    expect(cellOf(sim, flier)).toEqual([3, 10]);
    expect(sim.world.store.order[flier]).toBe(Order.Idle);
  });
});

describe("goal assignment leaves fliers out", () => {
  it("a lifter and a tank in one group both reach the target cell", () => {
    const sim = liftRig();
    const lifter = spawn(sim, DEFS.lifter, 2, 7);
    const tank = spawn(sim, DEFS.tank, 6, 7);
    sim.submit({ type: "move", unitIds: [lifter, tank], x: 8, y: 7 }, 0);
    stepTimes(sim, 20);
    expect(cellOf(sim, tank)).toEqual([8, 7]);
    expect(cellOf(sim, lifter)).toEqual([8, 7]);
  });

  it("a move onto a structure tile hovers exactly there", () => {
    const sim = liftRig();
    spawn(sim, DEFS.fort, 7, 6);
    const lifter = spawn(sim, DEFS.lifter, 2, 6);
    sim.submit({ type: "move", unitIds: [lifter], x: 8, y: 6 }, 0);
    stepTimes(sim, 10);
    expect(cellOf(sim, lifter)).toEqual([8, 6]);
  });
});

describe("a flier in flight", () => {
  function tankTrail(withFlier: boolean): number[] {
    const sim = liftRig();
    const tank = spawn(sim, DEFS.tank, 5, 3);
    if (withFlier) {
      const lifter = spawn(sim, DEFS.lifter, 2, 3);
      sim.submit({ type: "move", unitIds: [lifter], x: 14, y: 3 }, 0);
    }
    sim.submit({ type: "move", unitIds: [tank], x: 12, y: 3 }, 0);
    return Array.from({ length: 16 }, () => {
      sim.step();
      return sim.world.store.x[tank];
    });
  }

  it("never holds up a ground unit crossing its path", () => {
    expect(tankTrail(true)).toEqual(tankTrail(false));
  });
});
