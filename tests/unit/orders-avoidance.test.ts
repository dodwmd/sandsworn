import { describe, expect, it } from "vitest";
import { ONE, toInt } from "../../src/sim/fixed";
import { Order } from "../../src/sim/orderState";
import { despawnEntity } from "../../src/sim/world";
import type { Sim } from "../../src/sim/tick";
import {
  MAX_TICKS,
  assertNoSharedTiles,
  makeSim,
  order,
  positions,
  tile,
  ticksUntil,
  unit,
} from "./support/orderFixture";

describe("avoidance", () => {
  it("two units head-on never share a tile and both arrive", () => {
    const sim = makeSim();
    const east = unit(sim, 0, 5);
    const west = unit(sim, 8, 5);
    order(sim, { type: "move", unitIds: [east], x: 8, y: 5 });
    order(sim, { type: "move", unitIds: [west], x: 0, y: 5 });
    for (let tick = 0; tick < MAX_TICKS; tick++) {
      sim.step();
      assertNoSharedTiles(sim, [east, west]);
    }
    expect(tile(sim, east)).toEqual([8, 5]);
    expect(tile(sim, west)).toEqual([0, 5]);
  });

  it("re-paths around a unit that blocks the way after planning", () => {
    const sim = makeSim();
    const mover = unit(sim, 0, 0);
    order(sim, { type: "move", unitIds: [mover], x: 8, y: 0 });
    sim.step();
    sim.step();
    const blocker = unit(sim, 4, 0);
    order(sim, { type: "holdPosition", unitIds: [blocker] });
    for (let tick = 0; tick < MAX_TICKS; tick++) {
      sim.step();
      assertNoSharedTiles(sim, [mover, blocker]);
    }
    expect(tile(sim, mover)).toEqual([8, 0]);
  });

  it("gives up after repeated blocking instead of waiting forever", () => {
    const sim = makeSim(ONE, 6);
    const mover = unit(sim, 0, 0);
    order(sim, { type: "move", unitIds: [mover], x: 5, y: 0 });
    sim.step();
    for (let row = 0; row < 6; row++) {
      const wall = unit(sim, 3, row);
      order(sim, { type: "holdPosition", unitIds: [wall] });
    }
    const ticks = ticksUntil(sim, () => sim.world.store.order[mover] === Order.Idle);
    expect(ticks).toBeLessThan(MAX_TICKS);
    expect(toInt(sim.world.store.x[mover])).toBeLessThan(3);
  });

  it("a crowd crossing a square resolves without overlap", () => {
    const sim = makeSim();
    const ids = [0, 1, 2, 3].flatMap((i) => [unit(sim, 0, 4 + i), unit(sim, 9, 4 + i)]);
    ids.forEach((id, index) => {
      const goalX = index % 2 === 0 ? 9 : 0;
      order(sim, { type: "move", unitIds: [id], x: goalX, y: 4 + Math.floor(index / 2) });
    });
    for (let tick = 0; tick < MAX_TICKS; tick++) {
      sim.step();
      assertNoSharedTiles(sim, ids);
    }
    expect(ids.every((id) => sim.world.store.order[id] === Order.Idle)).toBe(true);
  });
});

describe("blocking and re-pathing", () => {
  function blockAhead(sim: Sim, mover: number): number {
    const next = sim.world.paths.next(mover);
    const blocker = unit(sim, next.x, next.y);
    order(sim, { type: "holdPosition", unitIds: [blocker] });
    return blocker;
  }

  it("waits for the patience window before re-pathing, then goes around", () => {
    const sim = makeSim();
    const mover = unit(sim, 0, 0);
    order(sim, { type: "move", unitIds: [mover], x: 8, y: 0 });
    sim.step();
    blockAhead(sim, mover);
    const { store, paths } = sim.world;
    sim.step();
    sim.step();
    expect(store.blockedTicks[mover]).toBe(2);
    expect(store.repaths[mover]).toBe(0);
    sim.step();
    expect(store.repaths[mover]).toBe(1);
    expect(paths.has(mover)).toBe(false);
    sim.step();
    expect(paths.has(mover)).toBe(true);
    expect(store.blockedTicks[mover]).toBe(0);
  });

  it("clears the blocked counter once the way is free again", () => {
    const sim = makeSim();
    const mover = unit(sim, 0, 0);
    order(sim, { type: "move", unitIds: [mover], x: 8, y: 0 });
    sim.step();
    const blocker = blockAhead(sim, mover);
    sim.step();
    sim.step();
    despawnEntity(sim.world, blocker);
    sim.step();
    expect(sim.world.store.blockedTicks[mover]).toBe(0);
    expect(tile(sim, mover)[0]).toBeGreaterThan(1);
  });

  it("gives up after the fifth block of the same order", () => {
    const sim = makeSim(ONE, 16);
    const mover = unit(sim, 0, 0);
    order(sim, { type: "move", unitIds: [mover], x: 15, y: 0 });
    sim.step();
    let blockers = 0;
    for (let tick = 0; tick < MAX_TICKS && sim.world.store.order[mover] !== Order.Idle; tick++) {
      const { stepping, blockedTicks } = sim.world.store;
      const free = stepping[mover] === 0 && blockedTicks[mover] === 0;
      if (free && sim.world.paths.has(mover) && blockers < 8) {
        blockAhead(sim, mover);
        blockers++;
      }
      sim.step();
    }
    expect(sim.world.store.order[mover]).toBe(Order.Idle);
    expect(blockers).toBe(5);
    expect(tile(sim, mover)[0]).toBeLessThan(15);
  });

  it("a waiting unit takes a new destination instead of its old path", () => {
    const sim = makeSim();
    const mover = unit(sim, 0, 0);
    order(sim, { type: "move", unitIds: [mover], x: 8, y: 0 });
    sim.step();
    blockAhead(sim, mover);
    sim.step();
    order(sim, { type: "move", unitIds: [mover], x: 0, y: 6 });
    const ticks = ticksUntil(sim, () => sim.world.store.order[mover] === Order.Idle);
    expect(tile(sim, mover)).toEqual([0, 6]);
    expect(ticks).toBeLessThanOrEqual(7);
  });

  it("units in a column advance in lockstep", () => {
    const sim = makeSim();
    const lead = unit(sim, 5, 0);
    const follower = unit(sim, 4, 0);
    order(sim, { type: "move", unitIds: [lead], x: 11, y: 0 });
    order(sim, { type: "move", unitIds: [follower], x: 10, y: 0 });
    sim.step();
    expect(tile(sim, lead)).toEqual([6, 0]);
    expect(tile(sim, follower)).toEqual([5, 0]);
  });
});

describe("order bookkeeping", () => {
  it("a new order resets the target and the re-path budget", () => {
    const sim = makeSim();
    const attacker = unit(sim, 0, 0);
    const victim = unit(sim, 6, 0, 1);
    order(sim, { type: "attack", unitIds: [attacker], targetId: victim });
    sim.step();
    sim.world.store.repaths[attacker] = 3;
    order(sim, { type: "move", unitIds: [attacker], x: 0, y: 3 });
    sim.step();
    expect(sim.world.store.targetId[attacker]).toBe(-1);
    expect(sim.world.store.repaths[attacker]).toBe(0);
  });

  it("despawning a moving unit forgets its path and movement state", () => {
    const sim = makeSim(ONE / 4);
    const id = unit(sim, 0, 0);
    order(sim, { type: "move", unitIds: [id], x: 6, y: 0 });
    sim.step();
    expect(sim.world.store.stepping[id]).toBe(1);
    despawnEntity(sim.world, id);
    expect(sim.world.paths.has(id)).toBe(false);
    const reused = unit(sim, 3, 3);
    expect(reused).toBe(id);
    expect(sim.world.store.stepping[reused]).toBe(0);
  });
});

describe("determinism", () => {
  function run(): string[] {
    const sim = makeSim(ONE / 3);
    const ids = [unit(sim, 0, 0), unit(sim, 7, 0), unit(sim, 3, 3), unit(sim, 6, 6)];
    order(sim, { type: "move", unitIds: [ids[0]], x: 7, y: 0 });
    order(sim, { type: "move", unitIds: [ids[1]], x: 0, y: 0 });
    order(sim, { type: "attackMove", unitIds: [ids[2]], x: 6, y: 6 });
    order(sim, { type: "move", unitIds: [ids[3]], x: 3, y: 3 });
    const trace: string[] = [];
    for (let tick = 0; tick < 80; tick++) {
      sim.step();
      trace.push(positions(sim));
    }
    return trace;
  }

  it("same inputs give the same positions every tick", () => {
    expect(run()).toEqual(run());
  });
});
