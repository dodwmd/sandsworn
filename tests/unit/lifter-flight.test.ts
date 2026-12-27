import { describe, expect, it } from "vitest";
import { rawGameContent } from "../../src/data/content";
import { loadGameData } from "../../src/data/loader";
import { createDefLookup } from "../../src/sim/defs";
import { fromInt, toInt } from "../../src/sim/fixed";
import { occupiedTiles } from "../../src/sim/occupancy";
import { Order } from "../../src/sim/orderState";
import type { Sim } from "../../src/sim/tick";
import { DEFS, liftRig, spawn, stepTimes, tilesWithRockAt } from "./support/lifterFixture";
import { spawnShipped } from "./support/shippedData";

const MOVE_TICKS = 60;

function cellOf(sim: Sim, id: number): number[] {
  return [toInt(sim.world.store.x[id]), toInt(sim.world.store.y[id])];
}

interface Dropped {
  sim: Sim;
  lifter: number;
  tank: number;
}

function carryAndDrop(
  lifterFirst: boolean,
  rocks: readonly (readonly [number, number])[] = [],
): Dropped {
  const sim = liftRig(tilesWithRockAt(rocks));
  const ids = lifterFirst
    ? { lifter: spawn(sim, DEFS.lifter, 4, 4), tank: spawn(sim, DEFS.harvester, 4, 4) }
    : { tank: spawn(sim, DEFS.harvester, 4, 4), lifter: spawn(sim, DEFS.lifter, 4, 4) };
  sim.submit({ type: "liftPickup", lifterId: ids.lifter, targetId: ids.tank }, 0);
  sim.step();
  sim.submit({ type: "liftDrop", lifterId: ids.lifter, x: 4, y: 4 }, 0);
  sim.step();
  return { sim, ...ids };
}

describe.each([
  ["lower", true],
  ["higher", false],
])("after a drop with the lifter at the %s id", (_label, lifterFirst) => {
  it("lets the dropped unit and the lifter both carry out a later move", () => {
    const { sim, lifter, tank } = carryAndDrop(lifterFirst);
    expect(sim.world.store.carriedBy[tank]).toBe(-1);
    sim.submit({ type: "move", unitIds: [tank], x: 4, y: 9 }, 0);
    sim.submit({ type: "move", unitIds: [lifter], x: 12, y: 2 }, 0);
    stepTimes(sim, MOVE_TICKS);
    expect(cellOf(sim, tank)).toEqual([4, 9]);
    expect(cellOf(sim, lifter)).toEqual([12, 2]);
    expect(sim.world.store.order[lifter]).toBe(Order.Idle);
  });

  it("rescues a harvester: set down on rock it can be ordered away", () => {
    const { sim, tank } = carryAndDrop(lifterFirst, [[4, 4]]);
    expect(sim.world.grid.isSafe(4, 4)).toBe(true);
    sim.submit({ type: "move", unitIds: [tank], x: 4, y: 10 }, 0);
    stepTimes(sim, MOVE_TICKS);
    expect(cellOf(sim, tank)).toEqual([4, 10]);
  });
});

describe("a lifter is a flier", () => {
  it("flies a plain move straight, each axis at its speed, ignoring units in the way", () => {
    const sim = liftRig();
    const lifter = spawn(sim, DEFS.lifter, 8, 5);
    for (let x = 9; x <= 12; x++) spawn(sim, DEFS.grunt, x, 6);
    sim.submit({ type: "move", unitIds: [lifter], x: 12, y: 8 }, 0);
    sim.step();
    expect(sim.world.store.x[lifter]).toBe(fromInt(8) + 98304);
    expect(sim.world.store.y[lifter]).toBe(fromInt(5) + 98304);
    stepTimes(sim, 2);
    expect(cellOf(sim, lifter)).toEqual([12, 8]);
    expect(sim.world.store.order[lifter]).toBe(Order.Idle);
  });

  it("flies onto a cell a ground unit stands on", () => {
    const sim = liftRig();
    const lifter = spawn(sim, DEFS.lifter, 2, 2);
    spawn(sim, DEFS.grunt, 6, 2);
    sim.submit({ type: "move", unitIds: [lifter], x: 6, y: 2 }, 0);
    stepTimes(sim, 6);
    expect(cellOf(sim, lifter)).toEqual([6, 2]);
  });

  it("does not block a ground unit walking through or onto the cell it hovers over", () => {
    const sim = liftRig();
    spawn(sim, DEFS.lifter, 5, 5);
    const through = spawn(sim, DEFS.tank, 5, 3);
    const onto = spawn(sim, DEFS.tank, 2, 5);
    sim.submit({ type: "move", unitIds: [through], x: 5, y: 8 }, 0);
    sim.submit({ type: "move", unitIds: [onto], x: 5, y: 5 }, 0);
    stepTimes(sim, MOVE_TICKS);
    expect(cellOf(sim, through)).toEqual([5, 8]);
    expect(cellOf(sim, onto)).toEqual([5, 5]);
  });

  it("does not let the unit it carries block the ground below it", () => {
    const sim = liftRig();
    const lifter = spawn(sim, DEFS.lifter, 5, 5);
    const cargo = spawn(sim, DEFS.tank, 5, 5);
    sim.submit({ type: "liftPickup", lifterId: lifter, targetId: cargo }, 0);
    sim.step();
    const walker = spawn(sim, DEFS.tank, 2, 5);
    sim.submit({ type: "move", unitIds: [walker], x: 5, y: 5 }, 0);
    stepTimes(sim, MOVE_TICKS);
    expect(cellOf(sim, walker)).toEqual([5, 5]);
  });

  it("is not counted as occupying its tile when a unit spawns", () => {
    const defs = createDefLookup(loadGameData(rawGameContent));
    const sim = liftRig();
    spawnShipped(sim, defs, "lifter", { owner: 0, x: 3, y: 3 });
    expect(occupiedTiles(sim.world, defs).size).toBe(0);
    spawnShipped(sim, defs, "infantry", { owner: 0, x: 4, y: 3 });
    expect([...occupiedTiles(sim.world, defs)]).toEqual([sim.world.grid.idx(4, 3)]);
    const cargo = spawnShipped(sim, defs, "infantry", { owner: 0, x: 3, y: 3 });
    sim.world.store.carriedBy[cargo] = 0;
    expect([...occupiedTiles(sim.world, defs)]).toEqual([sim.world.grid.idx(4, 3)]);
  });
});
