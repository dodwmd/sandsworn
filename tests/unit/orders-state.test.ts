import { describe, expect, it } from "vitest";
import { ONE } from "../../src/sim/fixed";
import { Order, Stepping } from "../../src/sim/orderState";
import { issueMove } from "../../src/sim/orders";
import { despawnEntity } from "../../src/sim/world";
import { makeSim, order, tile, unit } from "./support/orderFixture";

describe("issueMove", () => {
  it("sets the order and destination and resets the movement bookkeeping", () => {
    const sim = makeSim();
    const id = unit(sim, 0, 0);
    const { store, paths } = sim.world;
    store.repaths[id] = 3;
    store.blockedTicks[id] = 2;
    store.targetId[id] = 5;
    paths.assign(id, [{ x: 1, y: 0 }]);
    issueMove(sim.world, id, 4, 2);
    expect([store.order[id], store.destX[id], store.destY[id]]).toEqual([Order.Move, 4, 2]);
    expect([store.repaths[id], store.blockedTicks[id], store.targetId[id]]).toEqual([0, 0, -1]);
    expect(paths.has(id)).toBe(false);
    expect(store.stepping[id]).toBe(Stepping.Idle);
  });

  it("lets a step in progress finish and then drops the old path", () => {
    const sim = makeSim(ONE / 4);
    const id = unit(sim, 0, 0);
    order(sim, { type: "move", unitIds: [id], x: 6, y: 0 });
    sim.step();
    expect(sim.world.store.stepping[id]).toBe(Stepping.Moving);
    issueMove(sim.world, id, 0, 3);
    expect(sim.world.store.stepping[id]).toBe(Stepping.ThenReplan);
    for (let tick = 0; tick < 40; tick++) sim.step();
    expect(tile(sim, id)).toEqual([0, 3]);
  });

  it("moves a unit that harvest-style code redirects every few ticks", () => {
    const sim = makeSim();
    const id = unit(sim, 0, 0);
    issueMove(sim.world, id, 3, 0);
    for (let tick = 0; tick < 3; tick++) sim.step();
    issueMove(sim.world, id, 0, 0);
    for (let tick = 0; tick < 3; tick++) sim.step();
    expect(tile(sim, id)).toEqual([0, 0]);
    expect(sim.world.store.order[id]).toBe(Order.Idle);
  });
});

describe("movement bookkeeping resets", () => {
  it("a new order clears the blocked counter as well as the re-path count", () => {
    const sim = makeSim();
    const id = unit(sim, 0, 0);
    sim.world.store.blockedTicks[id] = 2;
    sim.world.store.repaths[id] = 2;
    order(sim, { type: "move", unitIds: [id], x: 3, y: 0 });
    sim.step();
    expect(sim.world.store.blockedTicks[id]).toBe(0);
    expect(sim.world.store.repaths[id]).toBe(0);
  });

  it("a freed slot comes back with no blocked ticks or re-paths", () => {
    const sim = makeSim();
    const id = unit(sim, 0, 0);
    sim.world.store.blockedTicks[id] = 2;
    sim.world.store.repaths[id] = 3;
    despawnEntity(sim.world, id);
    expect(sim.world.store.blockedTicks[id]).toBe(0);
    expect(sim.world.store.repaths[id]).toBe(0);
  });
});

describe("nearest free goal", () => {
  it("reaches beyond the first ring when a parked block surrounds the destination", () => {
    const sim = makeSim(ONE, 14);
    for (let row = 5; row <= 7; row++) {
      for (let column = 5; column <= 7; column++) {
        const holder = unit(sim, column, row);
        order(sim, { type: "holdPosition", unitIds: [holder] });
      }
    }
    const mover = unit(sim, 0, 0);
    order(sim, { type: "move", unitIds: [mover], x: 6, y: 6 });
    for (let tick = 0; tick < 40; tick++) sim.step();
    const [x, y] = tile(sim, mover);
    expect(Math.max(Math.abs(x - 6), Math.abs(y - 6))).toBe(2);
    expect(sim.world.store.order[mover]).toBe(Order.Idle);
  });
});
