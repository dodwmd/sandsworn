import { describe, expect, it } from "vitest";
import { NO_LEGS } from "./support/legRows";
import { rawGameContent } from "../../src/data/content";
import { loadGameData } from "../../src/data/loader";
import type { HudQueueEntry, HudRecord } from "../../src/game/protocol";
import { readyStructure, structureFootprint, structureItems } from "../../src/game/structureItems";
import type { ProductionContext } from "../../src/game/productionItems";
import { createDefLookup, EntityKind } from "../../src/sim/defs";
import { requireFaction } from "./support/shippedData";
import { snapshotOfRows, type Row } from "./support/snapshotFixtures";

const data = loadGameData(rawGameContent);
const defs = createDefLookup(data);
const QUEUE_LIMIT = 3;
const STRUCTURE_PRODUCER = 4294967295;

function contextFor(factionId: string): ProductionContext {
  return { defs, faction: requireFaction(data, factionId), queueLimit: QUEUE_LIMIT };
}

function structureRow(id: string, rowId: number, owner = 0): Row {
  const index = defs.structure(id)?.index ?? -1;
  return { id: rowId, x: 4, y: 4, owner, kind: EntityKind.structure, def: index };
}

function entry(structureId: string, id: number, progress: number, ready = false): HudQueueEntry {
  const def = defs.structure(structureId)?.index ?? -1;
  return { id, producer: STRUCTURE_PRODUCER, kind: "structure", def, progress, ready };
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

function itemOf(
  id: string,
  hud: HudRecord,
  rows: Row[],
  factionId = "meridian",
): ReturnType<typeof structureItems>[number] {
  const found = structureItems(contextFor(factionId), hud, snapshotOfRows(1, rows)).find(
    (i) => i.id === id,
  );
  if (!found) throw new Error(`${id} not listed`);
  return found;
}

describe("structure items", () => {
  it("lists the faction roster in order with data names, costs and power", () => {
    const items = structureItems(contextFor("meridian"), hudWith(), snapshotOfRows(1, []));
    const roster = data.factions.get("meridian")?.structures ?? [];
    expect(items.map((i) => i.id)).toEqual(roster);
    expect(items[1]).toMatchObject({
      name: data.structures.get("power")?.name,
      cost: data.structures.get("power")?.cost,
      power: data.structures.get("power")?.power,
    });
  });

  it("is available when the prerequisite stands and glint covers the cost", () => {
    const item = itemOf("power", hudWith(), [structureRow("yard", 1)]);
    expect(item.reason).toBeUndefined();
    expect(item.queued).toBe(0);
  });

  it("names the missing prerequisite from the data", () => {
    const item = itemOf("refinery", hudWith(), [structureRow("yard", 1)]);
    expect(item.reason).toBe("Needs Power Plant");
  });

  it("ignores prerequisites owned by the other player", () => {
    const item = itemOf("refinery", hudWith(), [structureRow("power", 1, 1)]);
    expect(item.reason).toBe("Needs Power Plant");
  });

  it("reports glint short of the uncommitted supplies", () => {
    const rows = [structureRow("yard", 1)];
    const short = itemOf("power", hudWith({ supplies: 200, committed: 100 }), rows);
    const enough = itemOf("power", hudWith({ supplies: 250, committed: 100 }), rows);
    expect(short.reason).toBe("Not enough glint");
    expect(enough.reason).toBeUndefined();
  });

  it("reports a full structure queue", () => {
    const queue = [entry("power", 1, 0.1), entry("power", 2, 0), entry("barracks", 3, 0)];
    const item = itemOf("refinery", hudWith({ queue }), [structureRow("power", 9)]);
    expect(item.reason).toBe("Queue full");
  });

  it("hides faction-only structures of the other house", () => {
    const meridian = structureItems(contextFor("meridian"), hudWith(), snapshotOfRows(1, []));
    const tessarine = structureItems(contextFor("tessarine"), hudWith(), snapshotOfRows(1, []));
    expect(meridian.map((i) => i.id)).not.toContain("tessarine-dust-sail");
    expect(tessarine.map((i) => i.id)).toContain("tessarine-dust-sail");
  });

  it("shows progress of the first unfinished copy and the queued count", () => {
    const queue = [entry("power", 1, 0.4), entry("power", 2, 0.1)];
    const item = itemOf("power", hudWith({ queue }), [structureRow("yard", 1)]);
    expect(item).toMatchObject({ queued: 2, progress: 0.4, ready: false });
  });

  it("marks a finished structure ready and available even when glint is short", () => {
    const queue = [entry("power", 1, 1, true)];
    const item = itemOf("power", hudWith({ supplies: 0, queue }), [structureRow("yard", 1)]);
    expect(item).toMatchObject({ ready: true, queued: 1 });
    expect(item.reason).toBeUndefined();
  });

  it("answers whether a structure is ready to place", () => {
    const hud = hudWith({ queue: [entry("power", 1, 1, true), entry("barracks", 2, 0.5)] });
    const context = contextFor("meridian");
    expect(readyStructure(context, hud, "power")).toBe(true);
    expect(readyStructure(context, hud, "barracks")).toBe(false);
    expect(readyStructure(context, hud, "refinery")).toBe(false);
    expect(readyStructure(context, hud, "nonsense")).toBe(false);
  });

  it("reads the footprint from the structure data", () => {
    expect(structureFootprint(contextFor("meridian"), "refinery")).toEqual({ w: 3, h: 2 });
    expect(structureFootprint(contextFor("meridian"), "nonsense")).toBeUndefined();
  });
});
