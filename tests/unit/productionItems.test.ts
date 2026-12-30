import { describe, expect, it } from "vitest";
import { rawGameContent } from "../../src/data/content";
import { loadGameData } from "../../src/data/loader";
import {
  producerFor,
  productionItems,
  type ProductionContext,
} from "../../src/game/productionItems";
import type { HudQueueEntry, HudRecord, SnapshotMessage } from "../../src/game/protocol";
import { createDefLookup, EntityKind } from "../../src/sim/defs";
import { requireFaction } from "./support/shippedData";
import { snapshotOfRows, type Row } from "./support/snapshotFixtures";

const data = loadGameData(rawGameContent);
const defs = createDefLookup(data);
const QUEUE_LIMIT = 5;
const BARRACKS = 10;
const OTHER_BARRACKS = 11;

function contextFor(factionId: string): ProductionContext {
  return { defs, faction: requireFaction(data, factionId), queueLimit: QUEUE_LIMIT };
}

function structureRow(id: string, rowId: number, owner = 0): Row {
  const index = defs.structure(id)?.index ?? -1;
  return { id: rowId, x: 4, y: 4, owner, kind: EntityKind.structure, def: index };
}

function snapshotWith(...rows: Row[]): SnapshotMessage {
  return snapshotOfRows(1, rows);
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
    ...overrides,
  };
}

function itemOf(
  unitId: string,
  hud: HudRecord,
  snapshot: SnapshotMessage,
  factionId = "meridian",
): ReturnType<typeof productionItems>[number] {
  const found = productionItems(contextFor(factionId), hud, snapshot).find((i) => i.id === unitId);
  if (!found) throw new Error(`${unitId} not listed`);
  return found;
}

describe("production items", () => {
  it("lists the faction's units in roster order with their data names", () => {
    const items = productionItems(contextFor("meridian"), hudWith(), snapshotWith());
    const roster = data.factions.get("meridian")?.units ?? [];
    expect(items.map((i) => i.id)).toEqual(roster);
    expect(items[0].name).toBe(data.units.get(roster[0])?.name);
  });

  it("is available when an own producer structure stands and glint covers the cost", () => {
    const item = itemOf("infantry", hudWith(), snapshotWith(structureRow("barracks", BARRACKS)));
    expect(item).toMatchObject({ cost: 100, queued: 0 });
    expect(item.reason).toBeUndefined();
  });

  it("names the missing producer structure from the data", () => {
    const snapshot = snapshotWith(structureRow("barracks", BARRACKS));
    expect(itemOf("medium-tank", hudWith(), snapshot).reason).toBe("Needs Vehicle Factory");
    expect(itemOf("infantry", hudWith(), snapshotWith()).reason).toBe("Needs Barracks");
  });

  it("ignores producer structures owned by another player", () => {
    const snapshot = snapshotWith(structureRow("barracks", BARRACKS, 1));
    expect(itemOf("infantry", hudWith(), snapshot).reason).toBe("Needs Barracks");
  });

  it("charges the faction's unit cost modifier", () => {
    const snapshot = snapshotWith(structureRow("barracks", BARRACKS));
    expect(itemOf("infantry", hudWith(), snapshot, "tessarine").cost).toBe(80);
  });

  it("is unaffordable when glint minus what the queue has committed is short of the cost", () => {
    const snapshot = snapshotWith(structureRow("barracks", BARRACKS));
    const enough = hudWith({ supplies: 100 });
    expect(itemOf("infantry", enough, snapshot).reason).toBeUndefined();
    const committed = hudWith({ supplies: 100, committed: 1 });
    expect(itemOf("infantry", committed, snapshot).reason).toBe("Not enough glint");
  });

  it("reports a full queue only when every producer of the unit is full", () => {
    const full = Array.from({ length: QUEUE_LIMIT }, (_, n) => entry("infantry", BARRACKS, n + 1));
    const hud = hudWith({ queue: full });
    const one = snapshotWith(structureRow("barracks", BARRACKS));
    expect(itemOf("infantry", hud, one).reason).toBe("Queue full");
    const two = snapshotWith(
      structureRow("barracks", BARRACKS),
      structureRow("barracks", OTHER_BARRACKS),
    );
    expect(itemOf("infantry", hud, two).reason).toBeUndefined();
  });

  it("counts queued copies and shows the progress of the one being built", () => {
    const queue = [entry("infantry", BARRACKS, 1, 0.4), entry("infantry", BARRACKS, 2)];
    const snapshot = snapshotWith(structureRow("barracks", BARRACKS));
    const item = itemOf("infantry", hudWith({ queue }), snapshot);
    expect(item).toMatchObject({ queued: 2, progress: 0.4 });
    expect(itemOf("scout-buggy", hudWith({ queue }), snapshot).queued).toBe(0);
  });

  it("picks the producer with the shortest queue, lowest id on a tie", () => {
    const context = contextFor("meridian");
    const snapshot = snapshotWith(
      structureRow("barracks", OTHER_BARRACKS),
      structureRow("barracks", BARRACKS),
    );
    expect(producerFor(context, hudWith(), snapshot, "infantry")).toBe(BARRACKS);
    const busy = hudWith({ queue: [entry("infantry", BARRACKS, 1)] });
    expect(producerFor(context, busy, snapshot, "infantry")).toBe(OTHER_BARRACKS);
  });

  it("offers no producer when the item is disabled or the unit is unknown", () => {
    const context = contextFor("meridian");
    expect(producerFor(context, hudWith(), snapshotWith(), "infantry")).toBeUndefined();
    const snapshot = snapshotWith(structureRow("barracks", BARRACKS));
    expect(producerFor(context, hudWith({ supplies: 0 }), snapshot, "infantry")).toBeUndefined();
    expect(producerFor(context, hudWith(), snapshot, "no-such-unit")).toBeUndefined();
  });
});
