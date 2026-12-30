import { describe, expect, it } from "vitest";
import { rawGameContent } from "../../src/data/content";
import { loadGameData } from "../../src/data/loader";
import type { HudQueueEntry, SnapshotMessage } from "../../src/game/protocol";
import { NOTICE_TICKS } from "../../src/game/heldNotice";
import { createReadyNotice } from "../../src/game/readyNotice";
import { createDefLookup } from "../../src/sim/defs";
import { EMPTY_HUD, snapshotOfRows } from "./support/snapshotFixtures";

const defs = createDefLookup(loadGameData(rawGameContent));
const STRUCTURE_PRODUCER = 4294967295;

function queued(structureId: string, id: number): HudQueueEntry {
  const def = defs.structure(structureId)?.index ?? -1;
  return { id, producer: STRUCTURE_PRODUCER, kind: "structure", def, progress: 1, ready: true };
}

function snapshotAt(
  tick: number,
  entries: readonly HudQueueEntry[],
  events: SnapshotMessage["events"] = [],
): SnapshotMessage {
  return { ...snapshotOfRows(tick, []), events, hud: { ...EMPTY_HUD, queue: [...entries] } };
}

const ready = (itemId: number, player = 0): SnapshotMessage["events"] => [
  { type: "structureReady", itemId, player },
];

describe("ready notice", () => {
  it("is empty until a structure item becomes ready", () => {
    const notice = createReadyNotice(defs, 0);
    expect(notice.observe(snapshotAt(1, []))).toBe("");
  });

  it("names the structure that became ready and says how to place it", () => {
    const notice = createReadyNotice(defs, 0);
    const text = notice.observe(snapshotAt(5, [queued("power", 7)], ready(7)));
    expect(text).toBe("Power Plant ready: click to place");
  });

  it("names the item the event points at when several are queued", () => {
    const notice = createReadyNotice(defs, 0);
    const entries = [queued("power", 7), queued("refinery", 8)];
    expect(notice.observe(snapshotAt(5, entries, ready(8)))).toBe("Refinery ready: click to place");
  });

  it("names the latest one when two items become ready in the same snapshot", () => {
    const notice = createReadyNotice(defs, 0);
    const entries = [queued("power", 7), queued("refinery", 8)];
    const events = [...ready(7), ...ready(8)];
    expect(notice.observe(snapshotAt(5, entries, events))).toBe("Refinery ready: click to place");
  });

  it("ignores another player's ready event and an item that is gone", () => {
    const notice = createReadyNotice(defs, 0);
    expect(notice.observe(snapshotAt(1, [queued("power", 7)], ready(7, 1)))).toBe("");
    expect(notice.observe(snapshotAt(2, [], ready(7)))).toBe("");
  });

  it("holds the text for the notice duration and then clears it", () => {
    const notice = createReadyNotice(defs, 0);
    notice.observe(snapshotAt(10, [queued("power", 7)], ready(7)));
    expect(notice.observe(snapshotAt(10 + NOTICE_TICKS - 1, [queued("power", 7)]))).not.toBe("");
    expect(notice.observe(snapshotAt(10 + NOTICE_TICKS, [queued("power", 7)]))).toBe("");
  });
});
