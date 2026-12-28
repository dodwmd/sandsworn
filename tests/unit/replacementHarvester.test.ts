import { describe, expect, it } from "vitest";
import { rawGameContent } from "../../src/data/content";
import { loadGameData } from "../../src/data/loader";
import { loadRules } from "../../src/data/rules";
import rulesJson from "../../src/data/rules.json";
import { createDefLookup } from "../../src/sim/defs";
import { toInt } from "../../src/sim/fixed";
import { installGameSystems } from "../../src/sim/gameSystems";
import { hashWorld } from "../../src/sim/hash";
import { reliefPlanOf } from "../../src/sim/reliefPlan";
import { Sim } from "../../src/sim/tick";
import { createWorld, type Player, type SimEvent } from "../../src/sim/world";
import { requireLevel, spawnShipped } from "./support/shippedData";

const data = loadGameData(rawGameContent);
const defs = createDefLookup(data);
const relief = loadRules(rulesJson).replacementHarvester;
const SIZE = 48;
const REFINERY = { x: 20, y: 20 };
const FACTORY = { x: 30, y: 30 };
const HARVESTER = defs.unit("harvester")?.index ?? -1;
const LIFTER = defs.unit("lifter")?.index ?? -1;
const HARVESTER_COST = defs.unit("harvester")?.def.cost ?? 0;
const FLIGHT_TICKS = 600;
const LEVEL = requireLevel(data, "level-01");
const callTick = relief.intervalTicks;
const settledTick = callTick + FLIGHT_TICKS;

interface Seat {
  readonly supplies?: number;
  readonly isAI?: boolean;
  readonly refinery?: boolean;
}

function seatOf(id: number, factionId: string, supplies: number, isAI: boolean): Player {
  return { id, factionId, supplies, powerProduced: 0, powerUsed: 0, isAI };
}

function simFor(players: Player[], source = data): Sim {
  const sim = new Sim(createWorld({ width: SIZE, height: SIZE, seed: 5, players }));
  installGameSystems(sim, source, LEVEL);
  return sim;
}

function newSim({ supplies = 0, isAI = false, refinery = true }: Seat = {}): Sim {
  const sim = simFor([seatOf(0, "meridian", supplies, isAI)]);
  if (refinery) spawnShipped(sim, defs, "refinery", { owner: 0, ...REFINERY });
  return sim;
}

function idsOf(sim: Sim, def: number): number[] {
  const { store } = sim.world;
  return [...store.alive()].filter((id) => store.def[id] === def);
}

function runUntil(sim: Sim, tick: number): SimEvent[] {
  const events: SimEvent[] = [];
  while (sim.world.tick < tick) events.push(...sim.step());
  return events;
}

describe("replacement harvester", () => {
  it("flies a harvester in carried by a lifter on the first interval tick", () => {
    const sim = newSim();
    runUntil(sim, callTick);
    expect(idsOf(sim, HARVESTER)).toHaveLength(0);
    sim.step();
    const [harvester] = idsOf(sim, HARVESTER);
    const [lifter] = idsOf(sim, LIFTER);
    expect(sim.world.store.carriedBy[harvester]).toBe(lifter);
    expect(sim.world.store.owner[harvester]).toBe(0);
  });

  it("sets the harvester down beside the refinery, reports it and sends the lifter away", () => {
    const sim = newSim();
    const events = runUntil(sim, settledTick);
    const [harvester] = idsOf(sim, HARVESTER);
    const { store } = sim.world;
    const at = { x: toInt(store.x[harvester]), y: toInt(store.y[harvester]) };
    expect(store.carriedBy[harvester]).toBe(-1);
    expect(Math.abs(at.x - REFINERY.x)).toBeLessThanOrEqual(4);
    expect(Math.abs(at.y - REFINERY.y)).toBeLessThanOrEqual(4);
    expect(idsOf(sim, LIFTER)).toHaveLength(0);
    const delivered = events.filter((event) => event.type === "harvesterDelivered");
    expect(delivered).toEqual([{ type: "harvesterDelivered", id: harvester, ...at }]);
  });

  it("charges nothing and calls in only one harvester while it is on the way", () => {
    const sim = newSim({ supplies: 7 });
    runUntil(sim, settledTick + callTick + 1);
    expect(idsOf(sim, HARVESTER)).toHaveLength(1);
    expect(sim.world.players[0].supplies).toBe(7);
  });

  it("calls in another when the replacement is lost", () => {
    const sim = newSim();
    runUntil(sim, settledTick);
    sim.world.store.free(idsOf(sim, HARVESTER)[0]);
    runUntil(sim, settledTick + callTick);
    expect(idsOf(sim, HARVESTER)).toHaveLength(1);
  });

  it("flies one in for the enemy seat as well", () => {
    const sim = newSim({ isAI: true });
    runUntil(sim, settledTick);
    expect(idsOf(sim, HARVESTER)).toHaveLength(1);
  });

  it("calls in nothing while the seat has a harvester", () => {
    const sim = newSim();
    spawnShipped(sim, defs, "harvester", { owner: 0, x: 5, y: 5 });
    runUntil(sim, settledTick);
    expect(idsOf(sim, HARVESTER)).toHaveLength(1);
    expect(idsOf(sim, LIFTER)).toHaveLength(0);
  });

  it("calls in nothing without a refinery", () => {
    const sim = newSim({ refinery: false });
    runUntil(sim, settledTick);
    expect(idsOf(sim, HARVESTER)).toHaveLength(0);
  });

  it("leaves a seat that can buy a harvester to buy it", () => {
    const sim = newSim({ supplies: HARVESTER_COST });
    spawnShipped(sim, defs, "factory", { owner: 0, ...FACTORY });
    runUntil(sim, settledTick);
    expect(idsOf(sim, HARVESTER)).toHaveLength(0);
  });

  it("calls in nothing while a harvester is queued", () => {
    const sim = newSim({ supplies: HARVESTER_COST * 3 });
    const factory = spawnShipped(sim, defs, "factory", { owner: 0, ...FACTORY });
    sim.submit({ type: "queueUnit", player: 0, producerId: factory, unitId: "harvester" }, 0);
    sim.step();
    sim.world.players[0].supplies = 0;
    runUntil(sim, callTick + 1);
    expect(idsOf(sim, LIFTER)).toHaveLength(0);
  });

  it("flies one in when the seat owns a factory but cannot afford a harvester", () => {
    const sim = newSim({ supplies: HARVESTER_COST - 1 });
    spawnShipped(sim, defs, "factory", { owner: 0, ...FACTORY });
    runUntil(sim, settledTick);
    expect(idsOf(sim, HARVESTER)).toHaveLength(1);
  });

  it("replays to the same hash", () => {
    const first = newSim();
    const second = newSim();
    runUntil(first, settledTick);
    runUntil(second, settledTick);
    expect(hashWorld(first.world)).toBe(hashWorld(second.world));
  });

  it("refuses rules that name a unit the data does not define", () => {
    expect(() => reliefPlanOf(defs, { ...relief, harvester: "no-such-unit" })).toThrow(
      /no-such-unit/,
    );
    expect(() => reliefPlanOf(defs, { ...relief, lifter: "no-such-unit" })).toThrow(/no-such-unit/);
  });

  it("ignores a harvester another seat has queued", () => {
    const sim = simFor([
      seatOf(0, "meridian", 0, false),
      seatOf(1, "tessarine", HARVESTER_COST * 3, true),
    ]);
    spawnShipped(sim, defs, "refinery", { owner: 0, ...REFINERY });
    const factory = spawnShipped(sim, defs, "factory", { owner: 1, ...FACTORY });
    sim.submit({ type: "queueUnit", player: 1, producerId: factory, unitId: "harvester" }, 1);
    sim.step();
    sim.world.players[1].supplies = 0;
    expect(sim.world.production.items).toHaveLength(1);
    runUntil(sim, settledTick);
    const { store } = sim.world;
    const own = idsOf(sim, HARVESTER).filter((id) => store.owner[id] === 0);
    expect(own).toHaveLength(1);
  });

  it("calls in nothing for a faction that cannot field a harvester", () => {
    const meridian = data.factions.get("meridian");
    if (!meridian) throw new Error("meridian missing from shipped data");
    const units = meridian.units.filter((unit) => unit !== "harvester");
    const factions = new Map(data.factions).set("meridian", { ...meridian, units });
    const sim = simFor([seatOf(0, "meridian", 0, false)], { ...data, factions });
    spawnShipped(sim, defs, "refinery", { owner: 0, ...REFINERY });
    runUntil(sim, settledTick);
    expect(idsOf(sim, HARVESTER)).toHaveLength(0);
  });

  it("announces nothing when the passenger was lost and its slot reused in flight", () => {
    const sim = newSim();
    runUntil(sim, callTick + 1);
    const [lost] = idsOf(sim, HARVESTER);
    sim.world.store.carriedBy[lost] = -1;
    sim.world.store.free(lost);
    const walker = spawnShipped(sim, defs, "infantry", { owner: 0, x: 3, y: 3 });
    expect(walker).toBe(lost);
    const events = runUntil(sim, settledTick);
    expect(events.filter((event) => event.type === "harvesterDelivered")).toHaveLength(0);
  });
});
