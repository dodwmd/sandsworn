import { describe, expect, it } from "vitest";
import { attachCargo } from "../../src/sim/lift/liftCargo";
import { Order } from "../../src/sim/orderState";
import type { SimEvent } from "../../src/sim/world";
import { QUEUE_LIMIT, queueRig, type QueueRig } from "./support/queueRig";

const MOVE = { type: "move", x: 9, y: 9, queued: true } as const;

function reasons(events: SimEvent[]): string[] {
  return events.flatMap((event) => (event.type === "commandRejected" ? [event.reason] : []));
}

const skips = (events: SimEvent[]): SimEvent[] =>
  events.filter((event) => event.type === "queueSkipped");

function fullWalker(rig: QueueRig): number {
  const id = rig.spawn("infantry", 0, 3, 3);
  rig.submit({ type: "move", unitIds: [id], x: 9, y: 3 });
  for (let leg = 0; leg < QUEUE_LIMIT; leg++) {
    rig.submit({ type: "move", unitIds: [id], x: 9, y: leg, queued: true });
  }
  return id;
}

describe("the queue guard filters units that cannot queue", () => {
  it("queues for the others and reports the skipped units once", () => {
    const rig = queueRig();
    const harvester = rig.spawn("harvester", 0, 4, 3);
    const trooper = rig.spawn("infantry", 0, 3, 3);
    const events = rig.submit({ ...MOVE, unitIds: [harvester, trooper] });
    expect(reasons(events)).toEqual([]);
    expect(skips(events)).toEqual([{ type: "queueSkipped", player: 0 }]);
    expect(rig.sim.world.store.order[trooper]).toBe(Order.Move);
    expect(rig.sim.world.store.order[harvester]).not.toBe(Order.Move);
    expect(rig.sim.log.at(-1)).toMatchObject({ command: { unitIds: [trooper] } });
  });

  it("filters a loaded lifter and a lifter on a lift mission", () => {
    const rig = queueRig();
    const loaded = rig.spawn("lifter", 0, 5, 3);
    attachCargo(rig.sim.world, loaded, rig.spawn("harvester", 0, 5, 3));
    const busy = rig.spawn("lifter", 0, 6, 3);
    rig.sim.world.store.order[busy] = Order.Pickup;
    const trooper = rig.spawn("infantry", 0, 3, 3);
    const events = rig.submit({ ...MOVE, unitIds: [loaded, busy, trooper] });
    expect(skips(events)).toHaveLength(1);
    expect(rig.sim.log.at(-1)).toMatchObject({ command: { unitIds: [trooper] } });
  });

  it("stays quiet when every unit can queue", () => {
    const rig = queueRig();
    const events = rig.submit({ ...MOVE, unitIds: [rig.spawn("infantry", 0, 3, 3)] });
    expect(skips(events)).toEqual([]);
  });

  it("refuses with cannotQueue and no skip report when no unit can queue", () => {
    const rig = queueRig();
    const events = rig.submit({ ...MOVE, unitIds: [rig.spawn("harvester", 0, 4, 3)] });
    expect(reasons(events)).toEqual(["cannotQueue"]);
    expect(skips(events)).toEqual([]);
  });

  it("refuses the whole command for a full queue and reports nothing skipped", () => {
    const rig = queueRig();
    const harvester = rig.spawn("harvester", 0, 4, 3);
    const full = fullWalker(rig);
    const events = rig.submit({ ...MOVE, unitIds: [harvester, full] });
    expect(reasons(events)).toEqual(["orderQueueFull"]);
    expect(skips(events)).toEqual([]);
  });
});
