import { describe, expect, it, vi } from "vitest";
import { createOutcomeWatch } from "../../src/game/outcomeWatch";
import type { SnapshotMessage } from "../../src/game/protocol";
import { snapshotOfRows } from "./support/snapshotFixtures";

function withEvents(tick: number, events: SnapshotMessage["events"]): SnapshotMessage {
  return { ...snapshotOfRows(tick, []), events };
}

describe("createOutcomeWatch", () => {
  it("reports a victory for the watched player", () => {
    const onOutcome = vi.fn();
    createOutcomeWatch(0, onOutcome)(withEvents(1, [{ type: "victory", player: 0 }]));
    expect(onOutcome).toHaveBeenCalledExactlyOnceWith("victory");
  });

  it("reports a defeat for the watched player", () => {
    const onOutcome = vi.fn();
    createOutcomeWatch(0, onOutcome)(withEvents(1, [{ type: "defeat", player: 0 }]));
    expect(onOutcome).toHaveBeenCalledExactlyOnceWith("defeat");
  });

  it("ignores another player's outcome and unrelated events", () => {
    const onOutcome = vi.fn();
    const watch = createOutcomeWatch(0, onOutcome);
    watch(withEvents(1, [{ type: "defeat", player: 1 }]));
    watch(withEvents(2, [{ type: "unitDied", id: 3 }]));
    watch(withEvents(3, []));
    expect(onOutcome).not.toHaveBeenCalled();
  });

  it("reports once however many snapshots repeat the event", () => {
    const onOutcome = vi.fn();
    const watch = createOutcomeWatch(0, onOutcome);
    watch(withEvents(1, [{ type: "victory", player: 0 }]));
    watch(withEvents(2, [{ type: "victory", player: 0 }]));
    watch(withEvents(3, [{ type: "defeat", player: 0 }]));
    expect(onOutcome).toHaveBeenCalledTimes(1);
  });

  it("is not latched by a rejected command before the victory in one snapshot", () => {
    const onOutcome = vi.fn();
    createOutcomeWatch(
      0,
      onOutcome,
    )(
      withEvents(1, [
        { type: "commandRejected", reason: "wrongOwner", player: 0 },
        { type: "victory", player: 0 },
      ]),
    );
    expect(onOutcome).toHaveBeenCalledExactlyOnceWith("victory");
  });

  it("is not latched by a rejected command in an earlier snapshot", () => {
    const onOutcome = vi.fn();
    const watch = createOutcomeWatch(0, onOutcome);
    watch(withEvents(1, [{ type: "commandRejected", reason: "wrongOwner", player: 0 }]));
    expect(onOutcome).not.toHaveBeenCalled();
    watch(withEvents(2, [{ type: "victory", player: 0 }]));
    expect(onOutcome).toHaveBeenCalledExactlyOnceWith("victory");
  });

  it("skips another player's event listed before the local outcome", () => {
    const onOutcome = vi.fn();
    createOutcomeWatch(
      0,
      onOutcome,
    )(
      withEvents(1, [
        { type: "defeat", player: 1 },
        { type: "defeat", player: 0 },
      ]),
    );
    expect(onOutcome).toHaveBeenCalledExactlyOnceWith("defeat");
  });
});
