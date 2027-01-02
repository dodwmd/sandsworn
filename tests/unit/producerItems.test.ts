import { describe, expect, it } from "vitest";
import { NO_LEGS } from "./support/legRows";
import { rawGameContent } from "../../src/data/content";
import { loadGameData } from "../../src/data/loader";
import type { StructureDef } from "../../src/data/schema";
import {
  producerItems,
  queueUnitCommands,
  type ProductionContext,
} from "../../src/game/productionItems";
import type { GameCommand, HudQueueEntry, HudRecord } from "../../src/game/protocol";
import { createDefLookup } from "../../src/sim/defs";
import { requireFaction } from "./support/shippedData";

const data = loadGameData(rawGameContent);
const defs = createDefLookup(data);
const QUEUE_LIMIT = 5;
const BARRACKS = 10;
const FACTORY = 11;
const OTHER_BARRACKS = 12;

function contextFor(factionId: string): ProductionContext {
  return { defs, faction: requireFaction(data, factionId), queueLimit: QUEUE_LIMIT };
}

function structureOf(id: string): StructureDef {
  const found = defs.structure(id)?.def;
  if (!found) throw new Error(`no structure ${id}`);
  return found;
}

function entry(unitId: string, producer: number, id: number, progress = 0): HudQueueEntry {
  const def = defs.unit(unitId)?.index ?? -1;
  return { id, producer, kind: "unit", def, progress, ready: false };
}

function hudWith(overrides: Partial<HudRecord> = {}): HudRecord {
  return {
    supplies: 1000,
    committed: 0,
    powerProduced: 0,
    powerUsed: 0,
    queue: [],
    rallies: [],
    repairs: [],
    queuedLegs: NO_LEGS,
    ...overrides,
  };
}

function itemsOf(
  producerId: number,
  structureId: string,
  hud: HudRecord,
  factionId = "meridian",
): ReturnType<typeof producerItems> {
  return producerItems(contextFor(factionId), hud, producerId, structureOf(structureId));
}

describe("producer items", () => {
  it("lists exactly what the structure produces, in the data's order", () => {
    expect(itemsOf(BARRACKS, "barracks", hudWith()).map((i) => i.id)).toEqual(
      structureOf("barracks").produces,
    );
    expect(itemsOf(FACTORY, "factory", hudWith()).map((i) => i.id)).toEqual(
      structureOf("factory").produces,
    );
  });

  it("lists nothing for a structure that trains nothing", () => {
    expect(itemsOf(BARRACKS, "power", hudWith())).toEqual([]);
    expect(itemsOf(BARRACKS, "yard", hudWith())).toEqual([]);
  });

  it("lists only units the faction fields", () => {
    const meridian = itemsOf(BARRACKS, "meridian-slab-works", hudWith()).map((i) => i.id);
    expect(meridian).toEqual(structureOf("meridian-slab-works").produces);
    expect(itemsOf(BARRACKS, "meridian-slab-works", hudWith(), "tessarine")).toEqual([]);
  });

  it("names units from data and charges the faction's unit cost", () => {
    const [infantry] = itemsOf(BARRACKS, "barracks", hudWith());
    expect(infantry).toMatchObject({ name: data.units.get("infantry")?.name, cost: 100 });
    expect(itemsOf(BARRACKS, "barracks", hudWith(), "tessarine")[0].cost).toBe(80);
  });

  it("is available with enough uncommitted glint and room in this queue", () => {
    expect(itemsOf(BARRACKS, "barracks", hudWith({ supplies: 100 }))[0].reason).toBeUndefined();
  });

  it("is unaffordable when glint minus committed is short of the cost", () => {
    const short = hudWith({ supplies: 100, committed: 1 });
    expect(itemsOf(BARRACKS, "barracks", short)[0].reason).toBe("Not enough glint");
  });

  it("is full only for the producer whose own queue is full", () => {
    const full = Array.from({ length: QUEUE_LIMIT }, (_, n) => entry("infantry", BARRACKS, n + 1));
    const hud = hudWith({ queue: full });
    expect(itemsOf(BARRACKS, "barracks", hud)[0].reason).toBe("Queue full");
    expect(itemsOf(OTHER_BARRACKS, "barracks", hud)[0].reason).toBeUndefined();
  });

  it("counts this producer's queued copies and the progress of the one being built", () => {
    const queue = [
      entry("infantry", BARRACKS, 1, 0.4),
      entry("infantry", BARRACKS, 2),
      entry("infantry", FACTORY, 3, 0.9),
    ];
    const [infantry] = itemsOf(BARRACKS, "barracks", hudWith({ queue }));
    expect(infantry).toMatchObject({ queued: 2, progress: 0.4 });
    expect(itemsOf(OTHER_BARRACKS, "barracks", hudWith({ queue }))[0].queued).toBe(0);
  });
});

describe("queue unit commands", () => {
  const ask = (unitId: string, copies: number, hud: HudRecord = hudWith()): GameCommand[] =>
    queueUnitCommands(contextFor("meridian"), hud, {
      producerId: BARRACKS,
      structure: structureOf("barracks"),
      unitId,
      copies,
    });
  const command = (unitId: string): GameCommand => ({
    type: "queueUnit",
    player: 0,
    producerId: BARRACKS,
    unitId,
  });

  it("queues one copy on the named producer", () => {
    expect(ask("infantry", 1)).toEqual([command("infantry")]);
  });

  it("queues the requested number when room and glint allow", () => {
    expect(ask("infantry", 5)).toEqual(Array.from({ length: 5 }, () => command("infantry")));
  });

  it("stops at the free slots of this producer's queue", () => {
    const queue = [entry("infantry", BARRACKS, 1), entry("infantry", BARRACKS, 2)];
    expect(ask("infantry", 5, hudWith({ queue }))).toHaveLength(QUEUE_LIMIT - 2);
  });

  it("stops at what the uncommitted glint buys", () => {
    expect(ask("infantry", 5, hudWith({ supplies: 250, committed: 40 }))).toHaveLength(2);
  });

  it("sends nothing when the glint is short", () => {
    expect(ask("infantry", 1, hudWith({ supplies: 99 }))).toEqual([]);
  });

  it("sends nothing for a unit this structure does not train or that does not exist", () => {
    expect(ask("medium-tank", 1)).toEqual([]);
    expect(ask("no-such-unit", 1)).toEqual([]);
  });
});
