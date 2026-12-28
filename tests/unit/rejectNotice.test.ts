import { describe, expect, it } from "vitest";
import { createRejectNotice, NOTICE_TICKS } from "../../src/game/rejectNotice";
import type { SnapshotMessage } from "../../src/game/protocol";
import { snapshotOfRows } from "./support/snapshotFixtures";

const PLAYER = 0;

function snapshotAt(tick: number, events: SnapshotMessage["events"] = []): SnapshotMessage {
  return { ...snapshotOfRows(tick, []), events };
}

const rejected = (reason: string, player = PLAYER): SnapshotMessage["events"] => [
  { type: "commandRejected", reason, player },
];

describe("reject notice", () => {
  it("is empty until the local player's command is rejected", () => {
    const notice = createRejectNotice(PLAYER);
    expect(notice.observe(snapshotAt(1))).toBe("");
    expect(notice.observe(snapshotAt(2, [{ type: "unitDied", id: 3 }]))).toBe("");
  });

  it("describes the rejection reason in words", () => {
    const notice = createRejectNotice(PLAYER);
    expect(notice.observe(snapshotAt(1, rejected("queueFull")))).toBe("Queue is full");
    expect(notice.observe(snapshotAt(2, rejected("notEnoughSupplies")))).toBe("Not enough glint");
  });

  it("ignores rejections for other players and reasons it has no words for", () => {
    const notice = createRejectNotice(PLAYER);
    expect(notice.observe(snapshotAt(1, rejected("queueFull", 1)))).toBe("");
    expect(notice.observe(snapshotAt(2, rejected("noSuchReason")))).toBe("");
  });

  it("keeps the message for a few seconds then clears it", () => {
    const notice = createRejectNotice(PLAYER);
    notice.observe(snapshotAt(10, rejected("queueFull")));
    expect(notice.observe(snapshotAt(10 + NOTICE_TICKS - 1))).toBe("Queue is full");
    expect(notice.observe(snapshotAt(10 + NOTICE_TICKS))).toBe("");
  });

  it("shows the latest of several rejections in one snapshot", () => {
    const notice = createRejectNotice(PLAYER);
    const events = [...rejected("queueFull"), ...rejected("notProducer")];
    expect(notice.observe(snapshotAt(1, events))).toBe("That structure cannot build this");
  });
});
