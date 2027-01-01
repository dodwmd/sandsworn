import { describe, expect, it } from "vitest";
import { toInt } from "../../src/sim/fixed";
import { Order } from "../../src/sim/orderState";
import { CourierLeg } from "../../src/sim/courierDuty";
import type { Sim } from "../../src/sim/tick";
import { eventsForPlayer } from "../../src/sim/eventRelevance";
import type { SimEvent } from "../../src/sim/world";
import {
  FACTORY,
  REFINERY,
  HARVESTER,
  HARVESTER_COST,
  LIFTER,
  callTick,
  defs,
  idsOf,
  newSim,
  runUntil,
  seatOf,
  SIZE,
  settledTick,
  simFor,
} from "./support/reliefFixture";
import { spawnShipped } from "./support/shippedData";

const OFF_DIAGONAL_REFINERY = { x: 30, y: 10 };
const EASTERN_REFINERY = { x: 40, y: 20 };
const SOUTHERN_REFINERY = { x: 10, y: 40 };
const TESSARINE_PRICE = (HARVESTER_COST * 800) / 1000;

interface Delivery {
  readonly courier: number;
  readonly harvester: number;
}

function deliver(sim: Sim): Delivery {
  runUntil(sim, callTick + 1);
  const [courier] = idsOf(sim, LIFTER);
  const [harvester] = idsOf(sim, HARVESTER);
  while (sim.world.tick < settledTick) {
    if (sim.step().some((event) => event.type === "harvesterDelivered")) break;
  }
  return { courier, harvester };
}

function rejections(events: readonly SimEvent[]): string[] {
  return events.flatMap((event) => (event.type === "commandRejected" ? [event.reason] : []));
}

function watchDeparture(
  sim: Sim,
  courier: number,
): { left: SimEvent[]; lastSeen: { x: number; y: number } } {
  const left: SimEvent[] = [];
  let lastSeen = tileOf(sim, courier);
  while (left.length === 0 && sim.world.tick < settledTick + 1200) {
    lastSeen = tileOf(sim, courier);
    left.push(...sim.step().filter((event) => event.type === "courierLeft"));
  }
  return { left, lastSeen };
}

function tileOf(sim: Sim, id: number): { x: number; y: number } {
  return { x: toInt(sim.world.store.x[id]), y: toInt(sim.world.store.y[id]) };
}

describe("courier is owned by the sim", () => {
  it("rejects every order that names only the inbound courier and still delivers", () => {
    const sim = newSim();
    runUntil(sim, callTick + 1);
    const [courier] = idsOf(sim, LIFTER);
    const [harvester] = idsOf(sim, HARVESTER);
    sim.submit({ type: "move", unitIds: [courier], x: 2, y: 2 }, 0);
    sim.submit({ type: "liftDrop", lifterId: courier, x: 2, y: 2 }, 0);
    sim.submit({ type: "stop", unitIds: [courier] }, 0);
    sim.submit({ type: "attackMove", unitIds: [courier], x: 2, y: 2 }, 0);
    sim.submit({ type: "holdPosition", unitIds: [courier] }, 0);
    sim.submit({ type: "harvest", unitIds: [courier], x: 2, y: 2 }, 0);
    sim.submit({ type: "returnCargo", unitIds: [courier] }, 0);
    expect(rejections(sim.step())).toEqual(Array<string>(7).fill("courierDuty"));
    runUntil(sim, settledTick);
    expect(sim.world.store.carriedBy[harvester]).toBe(-1);
  });

  it("rejects a pickup aimed at the departing courier and keeps the delivered harvester", () => {
    const sim = newSim();
    const { courier, harvester } = deliver(sim);
    sim.submit({ type: "liftPickup", lifterId: courier, targetId: harvester }, 0);
    sim.submit({ type: "move", unitIds: [courier], x: 2, y: 2 }, 0);
    expect(rejections(sim.step())).toEqual(["courierDuty", "courierDuty"]);
    runUntil(sim, settledTick);
    expect(sim.world.store.isAlive(harvester)).toBe(true);
    expect(sim.world.store.carriedBy[harvester]).toBe(-1);
  });

  it("rejects a pickup that names the courier as its target", () => {
    const sim = newSim();
    runUntil(sim, callTick + 1);
    const [courier] = idsOf(sim, LIFTER);
    const other = spawnShipped(sim, defs, "lifter", { owner: 0, x: 3, y: 3 });
    sim.submit({ type: "liftPickup", lifterId: other, targetId: courier }, 0);
    expect(rejections(sim.step())).toEqual(["courierDuty"]);
  });

  it("orders the rest of a mixed group and leaves the courier alone", () => {
    const sim = newSim();
    runUntil(sim, callTick + 1);
    const [courier] = idsOf(sim, LIFTER);
    const tank = spawnShipped(sim, defs, "medium-tank", { owner: 0, x: 3, y: 3 });
    const before = [sim.world.store.order[courier], sim.world.store.destX[courier]];
    sim.submit({ type: "move", unitIds: [tank, courier], x: 9, y: 9 }, 0);
    expect(rejections(sim.step())).toEqual([]);
    expect(sim.world.store.order[tank]).toBe(Order.Move);
    expect([sim.world.store.order[courier], sim.world.store.destX[courier]]).toEqual(before);
    expect(sim.world.store.timer[courier]).toBe(CourierLeg.Inbound);
  });

  it("does not read a tile coordinate as a unit id", () => {
    const sim = newSim();
    runUntil(sim, callTick + 1);
    const [courier] = idsOf(sim, LIFTER);
    const tank = spawnShipped(sim, defs, "medium-tank", { owner: 0, x: 3, y: 3 });
    sim.submit({ type: "move", unitIds: [tank], x: courier, y: courier }, 0);
    expect(rejections(sim.step())).toEqual([]);
  });

  it("does not mistake a polling harvester for a courier", () => {
    const sim = newSim();
    const harvester = spawnShipped(sim, defs, "harvester", { owner: 0, x: 3, y: 3 });
    sim.world.store.timer[harvester] = CourierLeg.Inbound;
    sim.submit({ type: "move", unitIds: [harvester], x: 9, y: 9 }, 0);
    expect(rejections(sim.step())).toEqual([]);
    expect(sim.world.store.order[harvester]).toBe(Order.Move);
  });

  it("still lets the player command an ordinary lifter", () => {
    const sim = newSim();
    const lifter = spawnShipped(sim, defs, "lifter", { owner: 0, x: 3, y: 3 });
    sim.submit({ type: "move", unitIds: [lifter], x: 5, y: 5 }, 0);
    expect(rejections(sim.step())).toEqual([]);
    expect(sim.world.store.timer[lifter]).toBe(CourierLeg.None);
  });

  it("sets down cargo it still holds instead of despawning with it", () => {
    const sim = newSim();
    const { courier } = deliver(sim);
    const stowaway = spawnShipped(sim, defs, "harvester", { owner: 0, x: 3, y: 3 });
    sim.world.store.carriedBy[stowaway] = courier;
    sim.world.store.order[courier] = Order.Idle;
    runUntil(sim, settledTick + 200);
    expect(sim.world.store.isAlive(stowaway)).toBe(true);
    expect(sim.world.store.carriedBy[stowaway]).toBe(-1);
    expect(sim.world.store.isAlive(courier)).toBe(false);
  });
});

describe("courier flight", () => {
  it("starts at the nearest edge and flies off to it, gone only on arrival", () => {
    const sim = newSim({ refineryAt: OFF_DIAGONAL_REFINERY });
    runUntil(sim, callTick + 1);
    const [courier] = idsOf(sim, LIFTER);
    expect(tileOf(sim, courier)).toEqual({ x: OFF_DIAGONAL_REFINERY.x, y: 0 });
    deliver(sim);
    expect(sim.world.store.isAlive(courier)).toBe(true);
    expect(tileOf(sim, courier).y).toBeGreaterThan(0);
    expect(sim.world.store.destY[courier]).toBe(0);
    let last = tileOf(sim, courier);
    while (sim.world.store.isAlive(courier)) {
      last = tileOf(sim, courier);
      sim.step();
    }
    expect(last.y).toBeLessThanOrEqual(1);
  });

  it("announces its departure with its id, owner and the tile it left from", () => {
    const sim = newSim();
    const { courier } = deliver(sim);
    const { left, lastSeen } = watchDeparture(sim, courier);
    expect(left).toEqual([{ type: "courierLeft", id: courier, owner: 0, ...lastSeen }]);
    expect(sim.world.store.isAlive(courier)).toBe(false);
  });

  it("names the seat that owns the courier, and only that seat sees it leave unseen", () => {
    const sim = simFor([seatOf(0, "meridian", 0, false), seatOf(1, "meridian", 0, false)]);
    spawnShipped(sim, defs, "refinery", { owner: 1, ...REFINERY });
    runUntil(sim, callTick + 1);
    const [courier] = idsOf(sim, LIFTER);
    const { left, lastSeen } = watchDeparture(sim, courier);
    expect(left).toEqual([{ type: "courierLeft", id: courier, owner: 1, ...lastSeen }]);
    const blind = { tileVisible: () => false, entityVisible: () => false };
    expect(eventsForPlayer(left, { player: 0, ...blind })).toEqual([]);
    expect(eventsForPlayer(left, { player: 1, ...blind })).toEqual(left);
  });

  it("starts at the east edge when the refinery is nearest to it", () => {
    const sim = newSim({ refineryAt: EASTERN_REFINERY });
    runUntil(sim, callTick + 1);
    const [courier] = idsOf(sim, LIFTER);
    expect(tileOf(sim, courier)).toEqual({ x: SIZE - 1, y: EASTERN_REFINERY.y });
  });

  it("flies off to the south edge when the refinery is nearest to it", () => {
    const sim = newSim({ refineryAt: SOUTHERN_REFINERY });
    deliver(sim);
    const [courier] = idsOf(sim, LIFTER);
    expect(sim.world.store.destY[courier]).toBe(SIZE - 1);
  });

  it("reports a delivery whose entities reuse slots with a later generation", () => {
    const sim = newSim();
    const spare = [3, 4].map((x) => spawnShipped(sim, defs, "infantry", { owner: 0, x, y: 3 }));
    for (const id of spare) sim.world.store.free(id);
    const events: SimEvent[] = [];
    while (sim.world.tick < settledTick) events.push(...sim.step());
    expect(events.filter((event) => event.type === "harvesterDelivered")).toHaveLength(1);
  });

  it("breaks an equal distance towards the west edge", () => {
    const sim = newSim();
    runUntil(sim, callTick + 1);
    const [courier] = idsOf(sim, LIFTER);
    expect(tileOf(sim, courier)).toEqual({ x: 0, y: 20 });
  });

  it("does not crash when only one free slot is left", () => {
    const sim = newSim();
    runUntil(sim, callTick);
    while (sim.world.store.hasRoom(2)) {
      spawnShipped(sim, defs, "infantry", { owner: 0, x: 3, y: 3 });
    }
    expect(() => sim.step()).not.toThrow();
    expect(idsOf(sim, LIFTER)).toHaveLength(0);
    expect(idsOf(sim, HARVESTER)).toHaveLength(0);
  });
});

describe("who needs a replacement", () => {
  it("scales the harvester price by the faction", () => {
    const afford = newSim({ factionId: "tessarine", supplies: TESSARINE_PRICE });
    spawnShipped(afford, defs, "factory", { owner: 0, ...FACTORY });
    runUntil(afford, settledTick);
    expect(idsOf(afford, HARVESTER)).toHaveLength(0);
    const short = newSim({ factionId: "tessarine", supplies: TESSARINE_PRICE - 1 });
    spawnShipped(short, defs, "factory", { owner: 0, ...FACTORY });
    runUntil(short, settledTick);
    expect(idsOf(short, HARVESTER)).toHaveLength(1);
  });

  it("is not blocked by a harvester queued at a factory that was destroyed", () => {
    const sim = simFor([seatOf(0, "meridian", HARVESTER_COST * 3, false)]);
    spawnShipped(sim, defs, "refinery", { owner: 0, x: 20, y: 20 });
    const factory = spawnShipped(sim, defs, "factory", { owner: 0, ...FACTORY });
    sim.submit({ type: "queueUnit", player: 0, producerId: factory, unitId: "harvester" }, 0);
    sim.step();
    sim.world.players[0].supplies = 0;
    sim.world.store.free(factory);
    runUntil(sim, callTick + 1);
    expect(idsOf(sim, LIFTER)).toHaveLength(1);
  });
});
