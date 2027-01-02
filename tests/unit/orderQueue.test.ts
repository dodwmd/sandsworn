import { describe, expect, it } from "vitest";
import { hashWorld } from "../../src/sim/hash";
import { toInt } from "../../src/sim/fixed";
import { attachCargo } from "../../src/sim/lift/liftCargo";
import { Order } from "../../src/sim/orderState";
import { despawnEntity, type SimEvent } from "../../src/sim/world";
import { atTicks, expectGolden } from "../golden/golden";
import { QUEUE_LIMIT, queueRig, type QueueRig } from "./support/queueRig";

const FULL_HP = 80;

function rejections(events: SimEvent[]): string[] {
  return events.flatMap((event) => (event.type === "commandRejected" ? [event.reason] : []));
}

function tileOf(rig: QueueRig, id: number): [number, number] {
  return [toInt(rig.sim.world.store.x[id]), toInt(rig.sim.world.store.y[id])];
}

function walker(rig: QueueRig): number {
  const id = rig.spawn("infantry", 0, 3, 3);
  rig.submit({ type: "move", unitIds: [id], x: 9, y: 3 });
  return id;
}

function fillQueue(rig: QueueRig, id: number): void {
  for (let leg = 0; leg < QUEUE_LIMIT; leg++) {
    rig.submit({ type: "move", unitIds: [id], x: 5, y: leg, queued: true });
  }
}

describe("queued orders", () => {
  it("visits queued legs in the order given", () => {
    const rig = queueRig();
    const id = walker(rig);
    rig.submit({ type: "move", unitIds: [id], x: 9, y: 9, queued: true });
    rig.submit({ type: "move", unitIds: [id], x: 3, y: 9, queued: true });
    const visited: string[] = [];
    for (let tick = 0; tick < 400; tick++) {
      rig.run(1);
      const stop = tileOf(rig, id).join(",");
      if (["9,3", "9,9", "3,9"].includes(stop) && visited.at(-1) !== stop) visited.push(stop);
    }
    expect(visited).toEqual(["9,3", "9,9", "3,9"]);
    expect(rig.sim.world.store.order[id]).toBe(Order.Idle);
    expect(rig.queuedLegs(id)).toBe(0);
  });

  it("starts at once when the unit has nothing to do", () => {
    const rig = queueRig();
    const id = rig.spawn("infantry", 0, 3, 3);
    rig.submit({ type: "move", unitIds: [id], x: 9, y: 3, queued: true });
    expect(rig.sim.world.store.order[id]).toBe(Order.Move);
    expect(rig.queuedLegs(id)).toBe(0);
  });

  it("runs a queued attack-move leg", () => {
    const rig = queueRig();
    const id = walker(rig);
    rig.submit({ type: "attackMove", unitIds: [id], x: 9, y: 9, queued: true });
    rig.run(400);
    expect(tileOf(rig, id)).toEqual([9, 9]);
  });

  it("rejects a leg beyond the limit and changes nothing", () => {
    const rig = queueRig();
    const id = walker(rig);
    fillQueue(rig, id);
    const events = rig.submit({ type: "move", unitIds: [id], x: 6, y: 6, queued: true });
    expect(rejections(events)).toEqual(["orderQueueFull"]);
    expect(rig.queuedLegs(id)).toBe(QUEUE_LIMIT);
  });

  it("rejects the whole command when one named unit is full", () => {
    const rig = queueRig();
    const full = walker(rig);
    fillQueue(rig, full);
    const other = walker(rig);
    const events = rig.submit({ type: "move", unitIds: [full, other], x: 6, y: 6, queued: true });
    expect(rejections(events)).toEqual(["orderQueueFull"]);
    expect(rig.queuedLegs(other)).toBe(0);
  });

  it("clears the queue on stop", () => {
    const rig = queueRig();
    const id = walker(rig);
    rig.submit({ type: "move", unitIds: [id], x: 9, y: 9, queued: true });
    rig.submit({ type: "stop", unitIds: [id] });
    expect(rig.queuedLegs(id)).toBe(0);
    rig.run(300);
    expect(rig.sim.world.store.order[id]).toBe(Order.Idle);
    expect(tileOf(rig, id)[1]).toBeLessThan(5);
  });

  it("replaces the queue with a plain order", () => {
    const rig = queueRig();
    const id = walker(rig);
    rig.submit({ type: "move", unitIds: [id], x: 9, y: 9, queued: true });
    rig.submit({ type: "move", unitIds: [id], x: 3, y: 6 });
    expect(rig.queuedLegs(id)).toBe(0);
    rig.run(300);
    expect(tileOf(rig, id)).toEqual([3, 6]);
  });

  it("clears the queue on hold", () => {
    const rig = queueRig();
    const id = walker(rig);
    rig.submit({ type: "move", unitIds: [id], x: 9, y: 9, queued: true });
    rig.submit({ type: "holdPosition", unitIds: [id] });
    expect(rig.queuedLegs(id)).toBe(0);
  });

  it("clears the queue on a plain attack", () => {
    const rig = queueRig();
    const id = walker(rig);
    const enemy = rig.spawn("infantry", 1, 20, 20);
    rig.submit({ type: "move", unitIds: [id], x: 9, y: 9, queued: true });
    rig.submit({ type: "attack", unitIds: [id], targetId: enemy });
    expect(rig.queuedLegs(id)).toBe(0);
  });

  it("skips a queued attack whose target is gone", () => {
    const rig = queueRig();
    const id = walker(rig);
    const enemy = rig.spawn("infantry", 1, 20, 20);
    rig.submit({ type: "attack", unitIds: [id], targetId: enemy, queued: true });
    rig.submit({ type: "move", unitIds: [id], x: 9, y: 9, queued: true });
    despawnEntity(rig.sim.world, enemy);
    rig.run(400);
    expect(tileOf(rig, id)).toEqual([9, 9]);
    expect(rig.queuedLegs(id)).toBe(0);
  });

  it("skips a queued attack whose target slot was reused", () => {
    const rig = queueRig();
    const id = walker(rig);
    const enemy = rig.spawn("infantry", 1, 20, 20);
    rig.submit({ type: "attack", unitIds: [id], targetId: enemy, queued: true });
    despawnEntity(rig.sim.world, enemy);
    expect(rig.spawn("infantry", 1, 20, 20)).toBe(enemy);
    rig.run(400);
    expect(rig.sim.world.store.order[id]).toBe(Order.Idle);
    expect(rig.hp(enemy)).toBe(FULL_HP);
  });

  it("attacks a queued target once the earlier leg is done", () => {
    const rig = queueRig();
    const id = walker(rig);
    const enemy = rig.spawn("infantry", 1, 9, 5);
    rig.submit({ type: "attack", unitIds: [id], targetId: enemy, queued: true });
    expect(rig.hp(enemy)).toBe(FULL_HP);
    rig.run(200);
    expect(rig.hp(enemy)).toBeLessThan(FULL_HP);
  });

  it("does not start a queued leg for a unit that is carried, and keeps the order of its legs", () => {
    const rig = queueRig();
    const id = walker(rig);
    const lifter = rig.spawn("lifter", 0, 3, 3);
    rig.submit({ type: "move", unitIds: [id], x: 9, y: 9, queued: true });
    const { store } = rig.sim.world;
    store.carriedBy[id] = lifter;
    store.order[id] = Order.Idle;
    rig.run(3);
    expect(rig.queuedLegs(id)).toBe(1);
    expect(store.order[id]).toBe(Order.Idle);
    store.carriedBy[id] = -1;
    rig.submit({ type: "move", unitIds: [id], x: 3, y: 9, queued: true });
    expect([store.destX[id], store.destY[id]]).toEqual([9, 9]);
    expect(rig.queuedLegs(id)).toBe(1);
  });

  it("skips a queued attack on a target that was carried or changed side", () => {
    const rig = queueRig();
    const id = walker(rig);
    const lifter = rig.spawn("lifter", 1, 20, 20);
    const carried = rig.spawn("infantry", 1, 20, 20);
    const turncoat = rig.spawn("infantry", 1, 21, 20);
    rig.submit({ type: "attack", unitIds: [id], targetId: carried, queued: true });
    rig.submit({ type: "attack", unitIds: [id], targetId: turncoat, queued: true });
    rig.sim.world.store.carriedBy[carried] = lifter;
    rig.sim.world.store.owner[turncoat] = 0;
    rig.sim.world.store.order[id] = Order.Idle;
    rig.run(1);
    expect(rig.sim.world.store.order[id]).toBe(Order.Idle);
    expect(rig.queuedLegs(id)).toBe(0);
  });

  it("logs a plain command without a queued key", () => {
    const rig = queueRig();
    walker(rig);
    expect(rig.sim.log[0].command).not.toHaveProperty("queued");
  });

  it("refuses queuing for harvesters", () => {
    const rig = queueRig();
    const harvester = rig.spawn("harvester", 0, 3, 3);
    rig.submit({ type: "move", unitIds: [harvester], x: 9, y: 3 });
    const events = rig.submit({ type: "move", unitIds: [harvester], x: 9, y: 9, queued: true });
    expect(rejections(events)).toEqual(["cannotQueue"]);
    expect(rig.queuedLegs(harvester)).toBe(0);
  });

  it("refuses queuing for a lifter that carries cargo", () => {
    const rig = queueRig();
    const lifter = rig.spawn("lifter", 0, 3, 3);
    attachCargo(rig.sim.world, lifter, rig.spawn("harvester", 0, 3, 3));
    const events = rig.submit({ type: "move", unitIds: [lifter], x: 9, y: 3, queued: true });
    expect(rejections(events)).toEqual(["cannotQueue"]);
  });

  it("queues for an empty lifter", () => {
    const rig = queueRig();
    const lifter = rig.spawn("lifter", 0, 3, 3);
    rig.submit({ type: "move", unitIds: [lifter], x: 9, y: 3 });
    const events = rig.submit({ type: "move", unitIds: [lifter], x: 9, y: 9, queued: true });
    expect(rejections(events)).toEqual([]);
    expect(rig.queuedLegs(lifter)).toBe(1);
  });

  it("rejects a queued flag that is not a boolean", () => {
    const rig = queueRig();
    const id = walker(rig);
    const bad = { type: "move", unitIds: [id], x: 9, y: 9, queued: "yes" };
    rig.sim.submit(bad, 0);
    expect(rejections(rig.run(1))).toEqual(["malformedCommand"]);
  });

  it("drops the queue when the unit dies and gives a reused slot none", () => {
    const rig = queueRig();
    const id = walker(rig);
    rig.submit({ type: "move", unitIds: [id], x: 9, y: 9, queued: true });
    despawnEntity(rig.sim.world, id);
    expect(rig.queuedLegs(id)).toBe(0);
    expect(rig.spawn("infantry", 0, 1, 1)).toBe(id);
    expect(rig.queuedLegs(id)).toBe(0);
  });

  it("spreads units that start the same leg together over distinct goals", () => {
    const rig = queueRig();
    const ids = [rig.spawn("infantry", 0, 3, 3), rig.spawn("infantry", 0, 3, 4)];
    rig.submit({ type: "move", unitIds: ids, x: 9, y: 3 });
    rig.submit({ type: "move", unitIds: ids, x: 9, y: 9, queued: true });
    for (const id of ids) rig.sim.world.store.order[id] = Order.Idle;
    rig.run(1);
    const { destX, destY } = rig.sim.world.store;
    const goals = new Set(ids.map((id) => `${String(destX[id])},${String(destY[id])}`));
    expect(goals.size).toBe(ids.length);
    expect(goals.has("9,9")).toBe(true);
  });

  it("puts the queue into the world hash", () => {
    const withLegs = (legs: number): string => {
      const rig = queueRig();
      const id = walker(rig);
      for (let leg = 0; leg < legs; leg++) {
        rig.submit({ type: "move", unitIds: [id], x: 8, y: 8, queued: true });
      }
      return hashWorld(rig.sim.world);
    };
    expect(withLegs(0)).not.toBe(withLegs(1));
    expect(withLegs(1)).not.toBe(withLegs(2));
    expect(withLegs(2)).toBe(withLegs(2));
  });

  it("replays to the pinned hashes", () => {
    const probes = [30, 90, 200];
    const rig = queueRig();
    const id = walker(rig);
    rig.submit({ type: "move", unitIds: [id], x: 9, y: 9, queued: true });
    rig.submit({ type: "attackMove", unitIds: [id], x: 3, y: 9, queued: true });
    const hashes: string[] = [];
    while (rig.sim.world.tick < probes[probes.length - 1]) {
      rig.run(1);
      if (probes.includes(rig.sim.world.tick)) hashes.push(hashWorld(rig.sim.world));
    }
    expectGolden("queued-orders", atTicks(probes, hashes));
  });
});
