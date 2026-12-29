import { describe, expect, it } from "vitest";
import { HarvestState } from "../../src/sim/harvestState";
import { Order } from "../../src/sim/orderState";
import { buildSnapshot } from "../../src/worker/snapshotMessage";
import { SCOUT, setup } from "./support/fogFixture";

describe("worker snapshot unit status columns", () => {
  it("carries each entity's order, harvest state and cargo", () => {
    const { sim, add } = setup(8, 8);
    const first = add(0, SCOUT, 1, 1);
    const second = add(0, SCOUT, 2, 2);
    const { store } = sim.world;
    store.order[second] = Order.Move;
    store.state[second] = HarvestState.Mining;
    store.cargo[second] = 40;
    const { message } = buildSnapshot(sim, [], 0);
    const rowOf = (id: number): number => message.entities.id.indexOf(id);
    expect(message.entities.order[rowOf(first)]).toBe(Order.Idle);
    expect(message.entities.order[rowOf(second)]).toBe(Order.Move);
    expect(message.entities.state[rowOf(second)]).toBe(HarvestState.Mining);
    expect(message.entities.cargo[rowOf(second)]).toBe(40);
    expect(message.entities.cargo[rowOf(first)]).toBe(0);
  });

  it("sends zeros for entities the viewer does not own", () => {
    const { sim, add } = setup(8, 8);
    const foe = add(1, SCOUT, 3, 3);
    const { store } = sim.world;
    store.order[foe] = Order.Move;
    store.state[foe] = HarvestState.Mining;
    store.cargo[foe] = 77;
    const { entities } = buildSnapshot(sim, [], 0).message;
    const row = entities.id.indexOf(foe);
    expect([entities.order[row], entities.state[row], entities.cargo[row]]).toEqual([0, 0, 0]);
  });

  it("transfers the new columns with the snapshot", () => {
    const { sim, add } = setup(8, 8);
    add(0, SCOUT, 1, 1);
    const { message, transfer } = buildSnapshot(sim, [], 0);
    for (const column of [message.entities.order, message.entities.state, message.entities.cargo]) {
      expect(transfer).toContain(column.buffer);
    }
  });
});
