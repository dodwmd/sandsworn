import { describe, expect, it } from "vitest";
import type { SnapshotMessage } from "../../src/game/protocol";
import { createStructureTracker } from "../../src/game/structureTracking";
import { EntityKind } from "../../src/sim/defs";
import { SelectionStore } from "../../src/ui/selectionStore";
import { snapshotOfRows, type Row } from "./support/snapshotFixtures";

const OWN = 0;
const SOLD = 33;
const OTHER = 34;
const structure = (id: number): Row => ({ id, x: 5, y: 5, owner: OWN, kind: EntityKind.structure });
const unit = (id: number): Row => ({ id, x: 5, y: 5, owner: OWN, kind: EntityKind.unit });
const sold = { type: "structureSold", id: SOLD, owner: OWN, x: 1, y: 1, w: 1, h: 1, refund: 5 };
const destroyed = { type: "structureDestroyed", id: SOLD, owner: OWN, x: 1, y: 1, w: 1, h: 1 };

function message(tick: number, rows: Row[], events: object[] = []): SnapshotMessage {
  return { ...snapshotOfRows(tick, rows), events: events as never };
}

function setup(selected: number[]): {
  store: SelectionStore;
  observe: (s: SnapshotMessage) => void;
} {
  const store = new SelectionStore();
  const tracker = createStructureTracker(store);
  tracker.observe(message(1, [structure(SOLD), structure(OTHER), unit(7)]));
  store.set(selected);
  return {
    store,
    observe: (snapshot) => {
      tracker.observe(snapshot);
    },
  };
}

describe("a selected structure across snapshot messages", () => {
  it("stays selected while it stays an own structure", () => {
    const { store, observe } = setup([SOLD]);
    observe(message(2, [structure(SOLD), unit(7)]));
    expect(store.current).toEqual([SOLD]);
  });

  it("is dropped when the sale event names it and a new own structure took the id", () => {
    const { store, observe } = setup([SOLD]);
    observe(message(2, [structure(SOLD)], [sold]));
    expect(store.current).toEqual([]);
  });

  it("is dropped when the sale event names it and an own unit took the id", () => {
    const { store, observe } = setup([SOLD]);
    observe(message(2, [unit(SOLD)], [sold]));
    expect(store.current).toEqual([]);
  });

  it("is dropped when a destruction event names it", () => {
    const { store, observe } = setup([SOLD]);
    observe(message(2, [structure(SOLD)], [destroyed]));
    expect(store.current).toEqual([]);
  });

  it("is dropped when the snapshot no longer has it", () => {
    const { store, observe } = setup([SOLD]);
    observe(message(2, [structure(OTHER)]));
    expect(store.current).toEqual([]);
  });

  it("is dropped when the id now belongs to something that is not an own structure", () => {
    const { store, observe } = setup([SOLD]);
    observe(message(2, [unit(SOLD)]));
    expect(store.current).toEqual([]);
  });

  it("is judged on every message, so two messages between frames cannot revive it", () => {
    const { store, observe } = setup([SOLD]);
    observe(message(2, [unit(SOLD)], [sold]));
    observe(message(3, [structure(SOLD)]));
    expect(store.current).toEqual([]);
  });

  it("ignores sale events for other structures", () => {
    const { store, observe } = setup([SOLD]);
    observe(message(2, [structure(SOLD), structure(OTHER)], [{ ...sold, id: OTHER }]));
    expect(store.current).toEqual([SOLD]);
  });

  it("leaves a unit selection alone, even for a unit that reuses a sold id", () => {
    const { store, observe } = setup([7]);
    observe(message(2, [structure(OTHER), unit(7)], [sold]));
    expect(store.current).toEqual([7]);
  });
});
