import { describe, expect, it } from "vitest";
import { ONE, fromInt } from "../../src/sim/fixed";
import { Order } from "../../src/sim/orderState";
import { spawnEntity } from "../../src/sim/world";
import {
  IMMOBILE_UNIT_DEF,
  assertNoSharedTiles,
  makeSim,
  order,
  tile,
  ticksUntil,
  unit,
} from "./support/orderFixture";

const DEF_OUTSIDE_SPEED_TABLE = 9;

describe("move orders", () => {
  it("arrives in the expected tick count at one tile per tick", () => {
    const sim = makeSim();
    const id = unit(sim, 0, 0);
    order(sim, { type: "move", unitIds: [id], x: 5, y: 0 });
    expect(ticksUntil(sim, () => sim.world.store.order[id] === Order.Idle)).toBe(5);
    expect(tile(sim, id)).toEqual([5, 0]);
  });

  it("moves in sub-tile increments at fractional speed", () => {
    const sim = makeSim(ONE / 4);
    const id = unit(sim, 0, 0);
    order(sim, { type: "move", unitIds: [id], x: 2, y: 0 });
    sim.step();
    sim.step();
    expect(sim.world.store.x[id]).toBe(ONE / 2);
    expect(ticksUntil(sim, () => sim.world.store.order[id] === Order.Idle)).toBe(6);
    expect(sim.world.store.x[id]).toBe(fromInt(2));
  });

  it("carries leftover movement across tiles and takes longer on diagonals", () => {
    const sim = makeSim();
    const id = unit(sim, 0, 0);
    order(sim, { type: "move", unitIds: [id], x: 3, y: 3 });
    expect(ticksUntil(sim, () => sim.world.store.order[id] === Order.Idle)).toBe(5);
    expect(tile(sim, id)).toEqual([3, 3]);
  });

  it("follows the A* path around a stationary unit", () => {
    const sim = makeSim();
    const mover = unit(sim, 0, 0);
    const blocker = unit(sim, 3, 0);
    order(sim, { type: "move", unitIds: [mover], x: 6, y: 0 });
    for (let tick = 0; tick < 12; tick++) {
      sim.step();
      assertNoSharedTiles(sim, [mover, blocker]);
    }
    expect(tile(sim, mover)).toEqual([6, 0]);
  });

  it("ends adjacent when the destination is occupied", () => {
    const sim = makeSim();
    const mover = unit(sim, 0, 0);
    unit(sim, 5, 5);
    order(sim, { type: "move", unitIds: [mover], x: 5, y: 5 });
    ticksUntil(sim, () => sim.world.store.order[mover] === Order.Idle);
    const [x, y] = tile(sim, mover);
    expect(Math.max(Math.abs(x - 5), Math.abs(y - 5))).toBe(1);
  });

  it("ends the order when the unit is already at the destination", () => {
    const sim = makeSim();
    const id = unit(sim, 2, 2);
    order(sim, { type: "move", unitIds: [id], x: 2, y: 2 });
    sim.step();
    expect(sim.world.store.order[id]).toBe(Order.Idle);
    expect(tile(sim, id)).toEqual([2, 2]);
  });

  it("gives up when the unit is boxed in by another seat's units", () => {
    const sim = makeSim(ONE, 6);
    const trapped = unit(sim, 0, 0);
    unit(sim, 1, 0, 1);
    unit(sim, 0, 1, 1);
    unit(sim, 1, 1, 1);
    order(sim, { type: "move", unitIds: [trapped], x: 5, y: 5 });
    sim.step();
    expect(sim.world.store.order[trapped]).toBe(Order.Idle);
    expect(tile(sim, trapped)).toEqual([0, 0]);
  });

  it("shoves out through idle units of its own seat when boxed in", () => {
    const sim = makeSim(ONE, 6);
    const trapped = unit(sim, 0, 0);
    const friends = [unit(sim, 1, 0), unit(sim, 0, 1), unit(sim, 1, 1)];
    order(sim, { type: "move", unitIds: [trapped], x: 5, y: 5 });
    ticksUntil(sim, () => sim.world.store.order[trapped] === Order.Idle);
    expect(tile(sim, trapped)).toEqual([5, 5]);
    for (const friend of friends) expect(sim.world.store.order[friend]).toBe(Order.Idle);
    assertNoSharedTiles(sim, [trapped, ...friends]);
  });

  it("does not move units whose definition has no speed", () => {
    const sim = makeSim(0);
    const id = unit(sim, 0, 0);
    order(sim, { type: "move", unitIds: [id], x: 4, y: 0 });
    for (let tick = 0; tick < 5; tick++) sim.step();
    expect(tile(sim, id)).toEqual([0, 0]);
  });

  it("fails loudly for a definition outside the speed table", () => {
    const sim = makeSim();
    spawnEntity(sim.world, { def: DEF_OUTSIDE_SPEED_TABLE, kind: 1, owner: 0, x: 0, y: 0, hp: 1 });
    expect(() => sim.step()).toThrow(`def ${String(DEF_OUTSIDE_SPEED_TABLE)}`);
  });

  it("fails loudly for a definition exactly one past the speed table", () => {
    const sim = makeSim();
    spawnEntity(sim.world, { def: IMMOBILE_UNIT_DEF + 1, kind: 1, owner: 0, x: 0, y: 0, hp: 1 });
    expect(() => sim.step()).toThrow(new RegExp(`def ${String(IMMOBILE_UNIT_DEF + 1)}`));
  });

  it("fails loudly for a negative definition instead of wrapping to the table end", () => {
    const sim = makeSim();
    spawnEntity(sim.world, { def: -1, kind: 1, owner: 0, x: 0, y: 0, hp: 1 });
    expect(() => sim.step()).toThrow(/def -1/);
  });

  it("tolerates entities placed outside the grid", () => {
    const sim = makeSim();
    const stray = unit(sim, 50, 50);
    const id = unit(sim, 0, 0);
    order(sim, { type: "move", unitIds: [id], x: 2, y: 0 });
    for (let tick = 0; tick < 4; tick++) sim.step();
    expect(tile(sim, id)).toEqual([2, 0]);
    expect(tile(sim, stray)).toEqual([50, 50]);
  });

  it("moves every unit in the command", () => {
    const sim = makeSim();
    const a = unit(sim, 0, 0);
    const b = unit(sim, 0, 4);
    order(sim, { type: "move", unitIds: [a, b], x: 6, y: 2 });
    ticksUntil(sim, () => sim.world.store.order[a] + sim.world.store.order[b] === Order.Idle);
    expect(tile(sim, a)).not.toEqual(tile(sim, b));
    expect(sim.world.store.order[b]).toBe(Order.Idle);
  });
});

describe("stop, hold, attack orders", () => {
  it("stop clears the order and halts on a tile boundary", () => {
    const sim = makeSim(ONE / 4);
    const id = unit(sim, 0, 0);
    order(sim, { type: "move", unitIds: [id], x: 6, y: 0 });
    sim.step();
    order(sim, { type: "stop", unitIds: [id] });
    for (let tick = 0; tick < 10; tick++) sim.step();
    expect(sim.world.store.order[id]).toBe(Order.Idle);
    expect(sim.world.store.x[id]).toBe(fromInt(1));
  });

  it("stop on a stationary unit leaves it where it is", () => {
    const sim = makeSim();
    const id = unit(sim, 3, 3);
    order(sim, { type: "stop", unitIds: [id] });
    sim.step();
    expect(tile(sim, id)).toEqual([3, 3]);
  });

  it("holdPosition prevents movement", () => {
    const sim = makeSim();
    const id = unit(sim, 3, 3);
    order(sim, { type: "holdPosition", unitIds: [id] });
    for (let tick = 0; tick < 5; tick++) sim.step();
    expect(sim.world.store.order[id]).toBe(Order.Hold);
    expect(tile(sim, id)).toEqual([3, 3]);
  });

  it("a move order replaces hold", () => {
    const sim = makeSim();
    const id = unit(sim, 3, 3);
    order(sim, { type: "holdPosition", unitIds: [id] });
    order(sim, { type: "move", unitIds: [id], x: 5, y: 3 });
    ticksUntil(sim, () => sim.world.store.order[id] === Order.Idle);
    expect(tile(sim, id)).toEqual([5, 3]);
  });

  it("a new move order mid-step finishes the step then heads to the new target", () => {
    const sim = makeSim(ONE / 4);
    const id = unit(sim, 0, 0);
    order(sim, { type: "move", unitIds: [id], x: 6, y: 0 });
    sim.step();
    order(sim, { type: "move", unitIds: [id], x: 0, y: 4 });
    ticksUntil(sim, () => sim.world.store.order[id] === Order.Idle);
    expect(tile(sim, id)).toEqual([0, 4]);
  });

  it("attack stores the target without moving", () => {
    const sim = makeSim();
    const attacker = unit(sim, 0, 0);
    const victim = unit(sim, 6, 0, 1);
    order(sim, { type: "attack", unitIds: [attacker], targetId: victim });
    for (let tick = 0; tick < 5; tick++) sim.step();
    expect(sim.world.store.order[attacker]).toBe(Order.Attack);
    expect(sim.world.store.targetId[attacker]).toBe(victim);
    expect(tile(sim, attacker)).toEqual([0, 0]);
  });

  it("attackMove travels to the destination like move", () => {
    const sim = makeSim();
    const id = unit(sim, 0, 0);
    order(sim, { type: "attackMove", unitIds: [id], x: 4, y: 0 });
    sim.step();
    expect(sim.world.store.order[id]).toBe(Order.AttackMove);
    ticksUntil(sim, () => sim.world.store.order[id] === Order.Idle);
    expect(tile(sim, id)).toEqual([4, 0]);
  });

  it("ignores commands that carry no order", () => {
    const sim = makeSim();
    const id = unit(sim, 1, 1);
    order(sim, { type: "sell", structureId: id });
    sim.step();
    expect(sim.world.store.order[id]).toBe(Order.Idle);
  });
});

describe("command ownership", () => {
  it("rejects orders for units the player does not own", () => {
    const sim = makeSim();
    const enemy = unit(sim, 0, 0, 1);
    order(sim, { type: "move", unitIds: [enemy], x: 4, y: 0 }, 0);
    const events = sim.step();
    expect(events).toEqual([{ type: "commandRejected", reason: "wrongOwner", player: 0 }]);
    expect(sim.world.store.order[enemy]).toBe(Order.Idle);
  });
});
