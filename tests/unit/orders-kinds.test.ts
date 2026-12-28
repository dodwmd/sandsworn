import { describe, expect, it } from "vitest";
import { Order } from "../../src/sim/orderState";
import { spawnEntity } from "../../src/sim/world";
import { IMMOBILE_UNIT_DEF, makeSim, order, tile, unit } from "./support/orderFixture";
import { rejections } from "./sim-fixture";

const DEF_OUTSIDE_SPEED_TABLE = 99;

const STRUCTURE = 2;
const STRUCTURE_DEF = 0;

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

  it("fails loudly for a unit whose def has no entry in the speed table", () => {
    const sim = makeSim();
    spawnEntity(sim.world, { def: DEF_OUTSIDE_SPEED_TABLE, kind: 1, owner: 0, x: 0, y: 0, hp: 5 });
    expect(() => sim.step()).toThrow(`def ${String(DEF_OUTSIDE_SPEED_TABLE)}`);
  });

  it("still accepts units", () => {
    const sim = makeSim();
    const walker = unit(sim, 0, 0);
    order(sim, { type: "move", unitIds: [walker], x: 2, y: 0 });
    for (let tick = 0; tick < 3; tick++) sim.step();
    expect(tile(sim, walker)).toEqual([2, 0]);
  });

  it("ends a move order on a unit that cannot move but keeps its hold order", () => {
    const sim = makeSim();
    const mover = unit(sim, 3, 3);
    const holder = unit(sim, 5, 5);
    sim.world.store.def[mover] = IMMOBILE_UNIT_DEF;
    sim.world.store.def[holder] = IMMOBILE_UNIT_DEF;
    order(sim, { type: "move", unitIds: [mover], x: 8, y: 8 });
    order(sim, { type: "holdPosition", unitIds: [holder] });
    sim.step();
    expect(sim.world.store.order[mover]).toBe(Order.Idle);
    expect(sim.world.store.order[holder]).toBe(Order.Hold);
    expect(tile(sim, mover)).toEqual([3, 3]);
  });
});
