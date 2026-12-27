import { describe, expect, it } from "vitest";
import { MOVED_EPSILON_TILES, SnapshotBuffer } from "../../src/game/interp";
import { snapshotOfRows, type Row } from "./support/snapshotFixtures";

function movingAfter(before: readonly Row[], after: readonly Row[]): number[] {
  const buffer = new SnapshotBuffer();
  buffer.push(snapshotOfRows(1, before));
  buffer.push(snapshotOfRows(2, after));
  return [...buffer.view(1).moving].sort((a, b) => a - b);
}

describe("SnapshotBuffer moving derivation", () => {
  it("marks an entity that changed position between the latest two snapshots", () => {
    expect(movingAfter([{ id: 1, x: 0, y: 0 }], [{ id: 1, x: 1, y: 0 }])).toEqual([1]);
    expect(movingAfter([{ id: 1, x: 0, y: 0 }], [{ id: 1, x: 0, y: -1 }])).toEqual([1]);
  });

  it("does not mark an entity that stayed put", () => {
    expect(movingAfter([{ id: 1, x: 4, y: 5 }], [{ id: 1, x: 4, y: 5 }])).toEqual([]);
  });

  it("treats a step of exactly the epsilon as still and anything larger as moving", () => {
    const base = { id: 1, y: 0 };
    expect(movingAfter([{ ...base, x: 8 }], [{ ...base, x: 8 + MOVED_EPSILON_TILES }])).toEqual([]);
    expect(movingAfter([{ ...base, x: 8 }], [{ ...base, x: 8 + MOVED_EPSILON_TILES * 2 }])).toEqual(
      [1],
    );
  });

  it("measures the epsilon on the combined distance, not per axis", () => {
    const diagonal = MOVED_EPSILON_TILES * 0.9;
    expect(
      movingAfter([{ id: 1, x: 8, y: 8 }], [{ id: 1, x: 8 + diagonal, y: 8 + diagonal }]),
    ).toEqual([1]);
  });

  it("pins the threshold in tiles: a slow unit step is moving and a tiny drift is standing", () => {
    const origin = { id: 1, x: 8, y: 8 };
    expect(movingAfter([origin], [{ ...origin, x: 8.05 }])).toEqual([1]);
    expect(movingAfter([origin], [{ ...origin, x: 8 + 1e-5 }])).toEqual([]);
    expect(movingAfter([origin], [{ ...origin, x: 8 + 0.0008 }])).toEqual([]);
    expect(movingAfter([origin], [{ ...origin, x: 8 + 0.0012 }])).toEqual([1]);
  });

  it("measures a diagonal step as a straight-line distance", () => {
    const origin = { id: 1, x: 8, y: 8 };
    const straightLineJustBelow = 0.0009 / Math.SQRT2;
    const stepped = { ...origin, x: 8 + straightLineJustBelow, y: 8 + straightLineJustBelow };
    expect(movingAfter([origin], [stepped])).toEqual([]);
    const straightLineJustAbove = 0.0011 / Math.SQRT2;
    const further = { ...origin, x: 8 + straightLineJustAbove, y: 8 + straightLineJustAbove };
    expect(movingAfter([origin], [further])).toEqual([1]);
  });

  it("matches entities by id, not by row order", () => {
    const before = [
      { id: 1, x: 0, y: 0 },
      { id: 2, x: 5, y: 5 },
    ];
    const reordered = [
      { id: 2, x: 5, y: 5 },
      { id: 1, x: 3, y: 0 },
    ];
    expect(movingAfter(before, reordered)).toEqual([1]);
  });

  it("does not mark spawned entities and ignores despawned ones", () => {
    expect(movingAfter([{ id: 1, x: 0, y: 0 }], [{ id: 2, x: 9, y: 9 }])).toEqual([]);
  });

  it("has no moving entities with a single snapshot or none", () => {
    const buffer = new SnapshotBuffer();
    expect(buffer.view(0).moving.size).toBe(0);
    buffer.push(snapshotOfRows(1, [{ id: 1, x: 3, y: 3 }]));
    expect(buffer.view(0).moving.size).toBe(0);
  });

  it("reports interpolated positions in the view", () => {
    const buffer = new SnapshotBuffer();
    buffer.push(snapshotOfRows(1, [{ id: 1, x: 0, y: 0 }]));
    buffer.push(snapshotOfRows(2, [{ id: 1, x: 10, y: 20 }]));
    expect(buffer.view(0.5).positions.get(1)).toEqual({ x: 5, y: 10 });
  });

  it("returns a unit that stops moving to standing", () => {
    const buffer = new SnapshotBuffer();
    buffer.push(snapshotOfRows(1, [{ id: 1, x: 0, y: 0 }]));
    buffer.push(snapshotOfRows(2, [{ id: 1, x: 1, y: 0 }]));
    buffer.push(snapshotOfRows(3, [{ id: 1, x: 1, y: 0 }]));
    expect(buffer.view(1).moving.size).toBe(0);
  });

  it("ignores a stale snapshot when deriving movement", () => {
    const buffer = new SnapshotBuffer();
    buffer.push(snapshotOfRows(1, [{ id: 1, x: 0, y: 0 }]));
    buffer.push(snapshotOfRows(3, [{ id: 1, x: 0, y: 0 }]));
    buffer.push(snapshotOfRows(2, [{ id: 1, x: 50, y: 0 }]));
    expect(buffer.view(1).moving.size).toBe(0);
  });
});
