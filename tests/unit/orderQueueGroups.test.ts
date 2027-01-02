import { describe, expect, it } from "vitest";
import { Order } from "../../src/sim/orderState";
import { queueRig } from "./support/queueRig";

describe("queued attacks that start in the same tick", () => {
  it("each unit attacks its own target", () => {
    const rig = queueRig();
    const first = rig.spawn("infantry", 0, 3, 3);
    const second = rig.spawn("infantry", 0, 3, 5);
    const near = rig.spawn("infantry", 1, 20, 20);
    const far = rig.spawn("infantry", 1, 25, 25);
    for (const id of [first, second]) rig.submit({ type: "move", unitIds: [id], x: 8, y: 8 });
    rig.submit({ type: "attack", unitIds: [first], targetId: near, queued: true });
    rig.submit({ type: "attack", unitIds: [second], targetId: far, queued: true });
    const { store } = rig.sim.world;
    store.order[first] = Order.Idle;
    store.order[second] = Order.Idle;
    rig.run(1);
    expect([store.order[first], store.order[second]]).toEqual([Order.Attack, Order.Attack]);
    expect([store.targetId[first], store.targetId[second]]).toEqual([near, far]);
  });
});
