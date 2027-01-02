import { describe, expect, it } from "vitest";
import { NOTICE_TICKS } from "../../src/game/heldNotice";
import type { SnapshotMessage } from "../../src/game/protocol";
import { createUnderAttackWatch } from "../../src/game/underAttackWatch";
import { snapshotOfRows } from "./support/snapshotFixtures";

const PLAYER = 0;
const PING_TICKS = 200;

const attacked = (
  owner: number,
  x: number,
  y: number,
  structure: boolean,
): SnapshotMessage["events"][number] => ({
  type: "assetAttacked",
  id: 9,
  owner,
  x,
  y,
  structure,
});

function snapshotAt(tick: number, events: SnapshotMessage["events"] = []): SnapshotMessage {
  return { ...snapshotOfRows(tick, []), events };
}

describe("the under-attack watch", () => {
  it("is quiet without an event", () => {
    const watch = createUnderAttackWatch(PLAYER, PING_TICKS);
    expect(watch.observe(snapshotAt(1))).toEqual({ text: "", target: null, pings: [] });
  });

  it("names a struck structure a base and offers its tile to jump to", () => {
    const watch = createUnderAttackWatch(PLAYER, PING_TICKS);
    const seen = watch.observe(snapshotAt(5, [attacked(PLAYER, 12, 7, true)]));
    expect(seen.text).toBe("Base under attack");
    expect(seen.target).toEqual({ x: 12, y: 7 });
    expect(seen.pings).toEqual([{ x: 12, y: 7, expiresAtTick: 5 + PING_TICKS }]);
  });

  it("names a struck unit a unit", () => {
    const watch = createUnderAttackWatch(PLAYER, PING_TICKS);
    const seen = watch.observe(snapshotAt(5, [attacked(PLAYER, 3, 4, false)]));
    expect(seen.text).toBe("Unit under attack");
  });

  it("ignores an enemy asset the player merely sees under fire", () => {
    const watch = createUnderAttackWatch(PLAYER, PING_TICKS);
    expect(watch.observe(snapshotAt(5, [attacked(1, 3, 4, true)]))).toEqual({
      text: "",
      target: null,
      pings: [],
    });
  });

  it("holds the line and its target for the notice time, then clears them", () => {
    const watch = createUnderAttackWatch(PLAYER, PING_TICKS);
    watch.observe(snapshotAt(5, [attacked(PLAYER, 12, 7, true)]));
    const held = watch.observe(snapshotAt(5 + NOTICE_TICKS - 1));
    expect(held.text).toBe("Base under attack");
    expect(held.target).toEqual({ x: 12, y: 7 });
    const gone = watch.observe(snapshotAt(5 + NOTICE_TICKS));
    expect(gone.text).toBe("");
    expect(gone.target).toBeNull();
  });

  it("keeps the ping after the line is gone and drops it at its own lifetime", () => {
    const watch = createUnderAttackWatch(PLAYER, PING_TICKS);
    watch.observe(snapshotAt(5, [attacked(PLAYER, 12, 7, true)]));
    expect(watch.observe(snapshotAt(5 + NOTICE_TICKS)).pings).toHaveLength(1);
    expect(watch.observe(snapshotAt(5 + PING_TICKS)).pings).toEqual([]);
  });

  it("does not stack a repeat on the same tile and follows the latest event for the line", () => {
    const watch = createUnderAttackWatch(PLAYER, PING_TICKS);
    watch.observe(snapshotAt(5, [attacked(PLAYER, 12, 7, true)]));
    const seen = watch.observe(snapshotAt(30, [attacked(PLAYER, 12, 7, true)]));
    expect(seen.pings).toEqual([{ x: 12, y: 7, expiresAtTick: 30 + PING_TICKS }]);
    const unit = watch.observe(snapshotAt(31, [attacked(PLAYER, 2, 2, false)]));
    expect([unit.text, unit.target]).toEqual(["Unit under attack", { x: 2, y: 2 }]);
    expect(unit.pings).toHaveLength(2);
  });

  it("ignores an event with a non-numeric tile", () => {
    const watch = createUnderAttackWatch(PLAYER, PING_TICKS);
    const bad = { type: "assetAttacked", id: 1, owner: PLAYER, x: "a", y: 2, structure: true };
    expect(watch.observe(snapshotAt(1, [bad])).text).toBe("");
  });

  it("follows the last strike of a snapshot, not the first", () => {
    const watch = createUnderAttackWatch(PLAYER, PING_TICKS);
    const seen = watch.observe(
      snapshotAt(5, [attacked(PLAYER, 1, 1, true), attacked(PLAYER, 2, 2, false)]),
    );
    expect([seen.text, seen.target]).toEqual(["Unit under attack", { x: 2, y: 2 }]);
  });

  it.each([
    ["a non-numeric y", { x: 3, y: "b" }],
    ["a non-numeric x", { x: "a", y: 3 }],
    ["a NaN tile", { x: NaN, y: 3 }],
    ["an infinite tile", { x: 3, y: Infinity }],
  ])("ignores an event with %s", (_label, tile) => {
    const watch = createUnderAttackWatch(PLAYER, PING_TICKS);
    const bad = { type: "assetAttacked", id: 1, owner: PLAYER, structure: true, ...tile };
    expect(watch.observe(snapshotAt(1, [bad]))).toEqual({ text: "", target: null, pings: [] });
  });

  it("calls an event without a structure flag a unit", () => {
    const watch = createUnderAttackWatch(PLAYER, PING_TICKS);
    const bare = { type: "assetAttacked", id: 1, owner: PLAYER, x: 3, y: 4 };
    expect(watch.observe(snapshotAt(1, [bare])).text).toBe("Unit under attack");
  });
});
