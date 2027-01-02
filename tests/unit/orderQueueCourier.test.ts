import { describe, expect, it } from "vitest";
import type { Sim } from "../../src/sim/tick";
import { Order } from "../../src/sim/orderState";
import type { SimEvent } from "../../src/sim/world";
import { spawnShipped } from "./support/shippedData";
import {
  callTick,
  defs,
  HARVESTER,
  idsOf,
  LIFTER,
  newSim,
  runUntil,
} from "./support/reliefFixture";

function reasons(events: readonly SimEvent[]): string[] {
  return events.flatMap((event) => (event.type === "commandRejected" ? [event.reason] : []));
}

function arrivingCourier(): {
  sim: Sim;
  courier: number;
  cargo: number;
  trooper: number;
} {
  const sim = newSim();
  runUntil(sim, callTick + 1);
  const [courier] = idsOf(sim, LIFTER);
  const [cargo] = idsOf(sim, HARVESTER);
  const trooper = spawnShipped(sim, defs, "infantry", { owner: 0, x: 3, y: 3 });
  return { sim, courier, cargo, trooper };
}

describe("a queued order that names the relief courier", () => {
  it("filters the courier out and queues the rest, as a plain order does", () => {
    const { sim, courier, trooper } = arrivingCourier();
    sim.world.store.order[trooper] = Order.Move;
    sim.submit({ type: "move", unitIds: [courier, trooper], x: 5, y: 5, queued: true }, 0);
    expect(reasons(sim.step())).toEqual([]);
    expect(sim.world.orderQueue.lengthOf(trooper)).toBe(1);
    expect(sim.world.orderQueue.lengthOf(courier)).toBe(0);
  });

  it("starts the order at once for an idle trooper named with the courier", () => {
    const { sim, courier, trooper } = arrivingCourier();
    sim.submit({ type: "move", unitIds: [courier, trooper], x: 5, y: 5, queued: true }, 0);
    expect(reasons(sim.step())).toEqual([]);
    expect(sim.world.store.order[trooper]).toBe(Order.Move);
  });

  it("is refused as courierDuty when it names only the courier", () => {
    const { sim, courier } = arrivingCourier();
    sim.submit({ type: "move", unitIds: [courier], x: 5, y: 5, queued: true }, 0);
    expect(reasons(sim.step())).toEqual(["courierDuty"]);
    expect(sim.world.orderQueue.lengthOf(courier)).toBe(0);
  });
});
