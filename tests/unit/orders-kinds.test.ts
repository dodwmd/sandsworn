import { describe, expect, it } from "vitest";
import { Order } from "../../src/sim/orderState";
import { spawnEntity } from "../../src/sim/world";
import { makeSim, order, tile, unit } from "./support/orderFixture";
import { rejections } from "./sim-fixture";

const STRUCTURE = 2;
const STRUCTURE_DEF = 1;

describe("orders and entity kinds", () => {
  it("rejects a move that names a structure", () => {
    const sim = makeSim();
    const wall = spawnEntity(sim.world, {
      def: STRUCTURE_DEF,
      kind: STRUCTURE,
      owner: 0,
      x: 0,
      y: 0,
      hp: 5,
    });
    expect(rejections(sim, { type: "move", unitIds: [wall], x: 4, y: 0 }, 0)).toEqual([
      "unknownUnit",
    ]);
  });

  it("rejects a mixed command that includes a structure", () => {
    const sim = makeSim();
    const walker = unit(sim, 0, 1);
    const wall = spawnEntity(sim.world, {
      def: STRUCTURE_DEF,
      kind: STRUCTURE,
      owner: 0,
      x: 0,
      y: 0,
      hp: 5,
    });
    expect(rejections(sim, { type: "move", unitIds: [walker, wall], x: 4, y: 0 }, 0)).toEqual([
      "unknownUnit",
    ]);
  });

  it("never walks a structure even when its order is forced", () => {
    const sim = makeSim();
    const wall = spawnEntity(sim.world, {
      def: STRUCTURE_DEF,
      kind: STRUCTURE,
      owner: 0,
      x: 0,
      y: 0,
      hp: 5,
    });
    sim.world.store.order[wall] = Order.Move;
    sim.world.store.destX[wall] = 4;
    for (let tick = 0; tick < 6; tick++) sim.step();
    expect(tile(sim, wall)).toEqual([0, 0]);
  });

  it("never walks a unit whose def has no entry in the speed table", () => {
    const sim = makeSim();
    const stray = spawnEntity(sim.world, { def: 99, kind: 1, owner: 0, x: 0, y: 0, hp: 5 });
    order(sim, { type: "move", unitIds: [stray], x: 4, y: 0 });
    for (let tick = 0; tick < 6; tick++) sim.step();
    expect(tile(sim, stray)).toEqual([0, 0]);
  });

  it("still accepts units", () => {
    const sim = makeSim();
    const walker = unit(sim, 0, 0);
    order(sim, { type: "move", unitIds: [walker], x: 2, y: 0 });
    for (let tick = 0; tick < 3; tick++) sim.step();
    expect(tile(sim, walker)).toEqual([2, 0]);
  });
});
