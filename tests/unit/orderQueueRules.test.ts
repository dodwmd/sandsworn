import { describe, expect, it } from "vitest";
import { toInt } from "../../src/sim/fixed";
import { attachCargo } from "../../src/sim/lift/liftCargo";
import { Order } from "../../src/sim/orderState";
import { despawnEntity, type SimEvent } from "../../src/sim/world";
import { QUEUE_LIMIT, queueRig, type QueueRig } from "./support/queueRig";

const FULL_HP = 80;

function reasons(events: SimEvent[]): string[] {
  return events.flatMap((event) => (event.type === "commandRejected" ? [event.reason] : []));
}

function walker(rig: QueueRig): number {
  const id = rig.spawn("infantry", 0, 3, 3);
  rig.submit({ type: "move", unitIds: [id], x: 9, y: 3 });
  return id;
}

function tileKey(rig: QueueRig, id: number): string {
  const { x, y } = rig.sim.world.store;
  return `${String(toInt(x[id]))},${String(toInt(y[id]))}`;
}

function stopsOf(rig: QueueRig, id: number, ticks: number, stops: string[]): string[] {
  const visited: string[] = [];
  for (let tick = 0; tick < ticks; tick++) {
    rig.run(1);
    const here = tileKey(rig, id);
    if (stops.includes(here) && visited.at(-1) !== here) visited.push(here);
  }
  return visited;
}

describe("queued legs", () => {
  it("runs a full queue of legs in the order given", () => {
    const rig = queueRig();
    const id = walker(rig);
    const legs = [
      [9, 9],
      [3, 9],
      [6, 6],
    ];
    expect(legs).toHaveLength(QUEUE_LIMIT);
    for (const [x, y] of legs) rig.submit({ type: "move", unitIds: [id], x, y, queued: true });
    const stops = ["9,3", "9,9", "3,9", "6,6"];
    expect(stopsOf(rig, id, 500, stops)).toEqual(stops);
  });

  it("runs a queued attack-move leg as an attack-move, engaging on the way and then going on", () => {
    const rig = queueRig();
    const id = rig.spawn("medium-tank", 0, 3, 3);
    rig.submit({ type: "move", unitIds: [id], x: 9, y: 3 });
    const enemy = rig.spawn("infantry", 1, 9, 6);
    rig.submit({ type: "attackMove", unitIds: [id], x: 9, y: 9, queued: true });
    rig.submit({ type: "move", unitIds: [id], x: 3, y: 9, queued: true });
    const orders = new Set<number>();
    for (let tick = 0; tick < 500; tick++) {
      rig.run(1);
      orders.add(rig.sim.world.store.order[id]);
    }
    expect(orders.has(Order.AttackMove)).toBe(true);
    expect(rig.hp(enemy)).toBeLessThan(FULL_HP);
    expect(tileKey(rig, id)).toBe("3,9");
  });

  it("starts a queued order at once for a held unit", () => {
    const rig = queueRig();
    const id = rig.spawn("infantry", 0, 3, 3);
    rig.submit({ type: "holdPosition", unitIds: [id] });
    rig.submit({ type: "move", unitIds: [id], x: 9, y: 3, queued: true });
    expect(rig.sim.world.store.order[id]).toBe(Order.Move);
    expect(rig.queuedLegs(id)).toBe(0);
  });

  it("runs a queued attack on a target whose slot was reused before the leg was queued", () => {
    const rig = queueRig();
    const id = walker(rig);
    despawnEntity(rig.sim.world, rig.spawn("infantry", 1, 20, 20));
    const enemy = rig.spawn("infantry", 1, 9, 5);
    expect(rig.sim.world.store.gen[enemy]).toBeGreaterThan(0);
    rig.submit({ type: "attack", unitIds: [id], targetId: enemy, queued: true });
    const orders = new Set<number>();
    for (let tick = 0; tick < 100; tick++) {
      rig.run(1);
      orders.add(rig.sim.world.store.order[id]);
    }
    expect(orders.has(Order.Attack)).toBe(true);
  });

  it("counts a unit named twice once", () => {
    const rig = queueRig();
    const id = walker(rig);
    rig.submit({ type: "move", unitIds: [id, id], x: 9, y: 9, queued: true });
    expect(rig.queuedLegs(id)).toBe(1);
  });

  it("treats queued false as a plain order", () => {
    const rig = queueRig();
    const id = walker(rig);
    rig.submit({ type: "move", unitIds: [id], x: 9, y: 9, queued: true });
    const events = rig.submit({ type: "move", unitIds: [id], x: 3, y: 6, queued: false });
    expect(reasons(events)).toEqual([]);
    expect(rig.queuedLegs(id)).toBe(0);
  });
});

describe("refusing queued orders", () => {
  it("reports cannotQueue before orderQueueFull for the same unit", () => {
    const rig = queueRig();
    const lifter = rig.spawn("lifter", 0, 3, 3);
    rig.submit({ type: "move", unitIds: [lifter], x: 9, y: 3 });
    for (let leg = 0; leg < QUEUE_LIMIT; leg++) {
      rig.submit({ type: "move", unitIds: [lifter], x: 9, y: leg, queued: true });
    }
    attachCargo(rig.sim.world, lifter, rig.spawn("harvester", 0, 3, 3));
    const events = rig.submit({ type: "move", unitIds: [lifter], x: 6, y: 6, queued: true });
    expect(reasons(events)).toEqual(["cannotQueue"]);
  });

  it("filters the unit that cannot queue and lets the full unit set the reason", () => {
    const rig = queueRig();
    const harvester = rig.spawn("harvester", 0, 4, 3);
    const full = walker(rig);
    for (let leg = 0; leg < QUEUE_LIMIT; leg++) {
      rig.submit({ type: "move", unitIds: [full], x: 9, y: leg, queued: true });
    }
    const events = rig.submit({
      type: "move",
      unitIds: [full, harvester],
      x: 6,
      y: 6,
      queued: true,
    });
    expect(harvester).toBeLessThan(full);
    expect(reasons(events)).toEqual(["orderQueueFull"]);
  });

  it("refuses a lifter that is on a pickup or drop mission", () => {
    const rig = queueRig();
    const lifter = rig.spawn("lifter", 0, 3, 3);
    for (const order of [Order.Pickup, Order.Drop]) {
      rig.sim.world.store.order[lifter] = order;
      const events = rig.submit({ type: "move", unitIds: [lifter], x: 9, y: 3, queued: true });
      expect(reasons(events)).toEqual(["cannotQueue"]);
    }
    expect(rig.queuedLegs(lifter)).toBe(0);
  });
});
