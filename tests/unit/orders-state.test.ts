import { describe, expect, it } from "vitest";
import { ONE } from "../../src/sim/fixed";
import { Order, Stepping } from "../../src/sim/orderState";
import { issueMove, issueStop } from "../../src/sim/orders";
import type { Sim } from "../../src/sim/tick";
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

  it("keeps finishing the current step when a third order arrives mid-step", () => {
    const sim = makeSim(ONE / 4);
    const id = unit(sim, 4, 4);
    issueMove(sim.world, id, 8, 4);
    sim.step();
    issueMove(sim.world, id, 4, 8);
    issueMove(sim.world, id, 6, 6);
    expect(sim.world.store.stepping[id]).toBe(Stepping.ThenReplan);
    for (let tick = 0; tick < 60; tick++) sim.step();
    expect(tile(sim, id)).toEqual([6, 6]);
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

function stopFields(sim: Sim, id: number): Record<string, unknown> {
  const { store, paths } = sim.world;
  return {
    order: store.order[id],
    targetId: store.targetId[id],
    repaths: store.repaths[id],
    blockedTicks: store.blockedTicks[id],
    stepping: store.stepping[id],
    hasPath: paths.has(id),
  };
}

function blockedMover(): { sim: Sim; id: number } {
  const sim = makeSim();
  const id = unit(sim, 0, 0);
  const { store, paths } = sim.world;
  store.order[id] = Order.Move;
  store.destX[id] = 5;
  store.destY[id] = 0;
  store.repaths[id] = 3;
  store.blockedTicks[id] = 2;
  store.targetId[id] = 7;
  paths.assign(id, [{ x: 1, y: 0 }]);
  return { sim, id };
}

describe("issueStop", () => {
  it("resets the same fields as the stop command", () => {
    const direct = blockedMover();
    const viaCommand = blockedMover();
    issueStop(direct.sim.world, direct.id);
    order(viaCommand.sim, { type: "stop", unitIds: [viaCommand.id] });
    viaCommand.sim.step();
    expect(stopFields(direct.sim, direct.id)).toEqual(stopFields(viaCommand.sim, viaCommand.id));
  });

  it("clears the order, target, counters and path", () => {
    const { sim, id } = blockedMover();
    issueStop(sim.world, id);
    expect(stopFields(sim, id)).toEqual({
      order: Order.Idle,
      targetId: -1,
      repaths: 0,
      blockedTicks: 0,
      stepping: Stepping.Idle,
      hasPath: false,
    });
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

describe("goals with no room", () => {
  it("keeps the ordered tile for units beyond the free tiles of a tiny map", () => {
    const sim = makeSim(ONE, 3);
    const ids = Array.from({ length: 11 }, (_, index) =>
      unit(sim, index % 3, Math.floor(index / 3) % 3),
    );
    order(sim, { type: "move", unitIds: ids, x: 1, y: 1 });
    sim.step();
    const { destX, destY } = sim.world.store;
    const goals = ids.map((id) => `${String(destX[id])},${String(destY[id])}`);
    expect(new Set(goals).size).toBe(9);
    expect(goals.slice(9)).toEqual(["1,1", "1,1"]);
  });

  it("gives up when every tile within reach of the destination is taken", () => {
    const sim = makeSim(ONE, 40);
    const holders: number[] = [];
    for (let y = 14; y <= 38; y++) {
      for (let x = 14; x <= 38; x++) holders.push(unit(sim, x, y));
    }
    order(sim, { type: "holdPosition", unitIds: holders });
    const mover = unit(sim, 0, 0);
    order(sim, { type: "move", unitIds: [mover], x: 26, y: 26 });
    sim.step();
    expect(sim.world.store.order[mover]).toBe(Order.Idle);
    expect(tile(sim, mover)).toEqual([0, 0]);
  });
});

describe("repeated orders mid-step", () => {
  it("keeps the step finishing when a second order arrives before it ends", () => {
    const sim = makeSim(ONE / 4);
    const id = unit(sim, 0, 0);
    order(sim, { type: "move", unitIds: [id], x: 6, y: 0 });
    sim.step();
    order(sim, { type: "move", unitIds: [id], x: 0, y: 3 });
    sim.step();
    order(sim, { type: "move", unitIds: [id], x: 3, y: 3 });
    sim.step();
    expect(sim.world.store.stepping[id]).toBe(Stepping.ThenReplan);
    for (let tick = 0; tick < 60; tick++) sim.step();
    expect(tile(sim, id)).toEqual([3, 3]);
  });
});
