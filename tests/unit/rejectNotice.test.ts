import { describe, expect, it } from "vitest";
import { NOTICE_TICKS } from "../../src/game/heldNotice";
import { createRejectNotice, wasRejected } from "../../src/game/rejectNotice";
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

  it("says a full-health structure needs no repair", () => {
    const notice = createRejectNotice(PLAYER);
    expect(notice.observe(snapshotAt(1, rejected("fullHealth")))).toBe("Already at full health");
  });

  it("explains why an unload order was refused", () => {
    const notice = createRejectNotice(PLAYER);
    expect(notice.observe(snapshotAt(1, rejected("noRefinery")))).toBe("You have no refinery");
    expect(notice.observe(snapshotAt(2, rejected("notHarvester")))).toBe(
      "Only harvesters can unload",
    );
  });

  it("explains why a queued order was refused", () => {
    const notice = createRejectNotice(PLAYER);
    expect(notice.observe(snapshotAt(1, rejected("orderQueueFull")))).toBe("Order queue is full");
    expect(notice.observe(snapshotAt(2, rejected("cannotQueue")))).toBe(
      "Those units cannot queue orders",
    );
  });

  it("explains why a slab was refused", () => {
    const notice = createRejectNotice(PLAYER);
    expect(notice.observe(snapshotAt(1, rejected("notRock")))).toBe("Slabs need bare rock");
    expect(notice.observe(snapshotAt(2, rejected("alreadySlab")))).toBe("Already concrete");
    expect(notice.observe(snapshotAt(3, rejected("notAdjacent")))).toBe(
      "Slabs must touch existing concrete",
    );
    expect(notice.observe(snapshotAt(4, rejected("notSeen")))).toBe(
      "Slabs need ground you can see",
    );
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

describe("skipped queue units", () => {
  it("shows the skip text to the issuing player only", () => {
    const skipped = (player: number): SnapshotMessage["events"] => [
      { type: "queueSkipped", player },
    ];
    expect(createRejectNotice(PLAYER).observe(snapshotAt(1, skipped(PLAYER)))).toBe(
      "Some units skipped: they cannot queue orders",
    );
    expect(createRejectNotice(PLAYER).observe(snapshotAt(1, skipped(1)))).toBe("");
  });
});

describe("wasRejected", () => {
  it("matches the local player's rejection of that reason only", () => {
    const snapshot = snapshotAt(1, rejected("invalidTile"));
    expect(wasRejected(snapshot, PLAYER, "invalidTile")).toBe(true);
    expect(wasRejected(snapshot, PLAYER, "notReady")).toBe(false);
    expect(wasRejected(snapshot, 1, "invalidTile")).toBe(false);
    expect(wasRejected(snapshotAt(2), PLAYER, "invalidTile")).toBe(false);
  });

  it("ignores other events", () => {
    const snapshot = snapshotAt(1, [{ type: "unitDied", reason: "invalidTile", player: PLAYER }]);
    expect(wasRejected(snapshot, PLAYER, "invalidTile")).toBe(false);
  });
});
