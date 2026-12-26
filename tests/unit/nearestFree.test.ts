import { describe, expect, it } from "vitest";
import { findNearestFree } from "../../src/sim/nearestFree";
import { Grid } from "../../src/sim/terrain";

const wide = (): Grid => new Grid(9, 5);
const none = (): boolean => false;
const all = (): boolean => true;
const cells =
  (...blocked: [number, number][]) =>
  (x: number, y: number): boolean =>
    blocked.some(([bx, by]) => bx === x && by === y);

describe("findNearestFree", () => {
  it("returns the start cell when free", () => {
    expect(findNearestFree(wide(), { x: 6, y: 3 }, none, 3)).toEqual({ x: 6, y: 3 });
  });

  it("skips a blocked start and picks the first cell of the next ring in row-major order", () => {
    expect(findNearestFree(wide(), { x: 4, y: 2 }, cells([4, 2]), 3)).toEqual({ x: 3, y: 1 });
  });

  it("moves to the next ring when the whole ring is blocked", () => {
    const ring = (x: number, y: number): boolean => Math.max(Math.abs(x - 4), Math.abs(y - 2)) <= 1;
    expect(findNearestFree(wide(), { x: 4, y: 2 }, ring, 3)).toEqual({ x: 2, y: 0 });
  });

  it("breaks ties by row then column", () => {
    const blocked = cells([3, 1], [4, 1], [5, 1], [4, 2], [3, 2]);
    expect(findNearestFree(wide(), { x: 4, y: 2 }, blocked, 2)).toEqual({ x: 5, y: 2 });
    expect(findNearestFree(wide(), { x: 4, y: 2 }, cells([4, 2], [3, 1], [4, 1]), 2)).toEqual({
      x: 5,
      y: 1,
    });
  });

  it("prefers the left side before the right side of a middle row", () => {
    const onlySides = (x: number, y: number): boolean => !(y === 2 && (x === 2 || x === 6));
    expect(findNearestFree(wide(), { x: 4, y: 2 }, onlySides, 3)).toEqual({ x: 2, y: 2 });
  });

  it("stays within bounds at the top-left corner", () => {
    expect(findNearestFree(wide(), { x: 0, y: 0 }, cells([0, 0]), 2)).toEqual({ x: 1, y: 0 });
  });

  it("stays within bounds at the bottom-right corner of a non-square map", () => {
    const blocked = cells([8, 4], [7, 4], [7, 3]);
    expect(findNearestFree(wide(), { x: 8, y: 4 }, blocked, 2)).toEqual({ x: 8, y: 3 });
  });

  it("finds cells along the long axis beyond the short axis height", () => {
    const blocked = (x: number): boolean => x < 7;
    expect(findNearestFree(wide(), { x: 0, y: 2 }, blocked, 8)).toEqual({ x: 7, y: 0 });
  });

  it("returns null when every cell is blocked", () => {
    expect(findNearestFree(wide(), { x: 4, y: 2 }, all, 9)).toBeNull();
  });

  it("returns null when the only free cell lies beyond maxRadius", () => {
    const blocked = (x: number, y: number): boolean => !(x === 8 && y === 4);
    expect(findNearestFree(wide(), { x: 4, y: 2 }, blocked, 3)).toBeNull();
    expect(findNearestFree(wide(), { x: 4, y: 2 }, blocked, 4)).toEqual({ x: 8, y: 4 });
  });

  it("with radius zero only tests the start cell", () => {
    expect(findNearestFree(wide(), { x: 4, y: 2 }, cells([4, 2]), 0)).toBeNull();
    expect(findNearestFree(wide(), { x: 4, y: 2 }, none, 0)).toEqual({ x: 4, y: 2 });
  });

  it("returns null for a start outside the grid", () => {
    expect(findNearestFree(wide(), { x: 20, y: 20 }, none, 3)).toBeNull();
  });

  it("is deterministic across repeated calls", () => {
    const blocked = cells([4, 2], [3, 2], [5, 2]);
    const first = findNearestFree(wide(), { x: 4, y: 2 }, blocked, 4);
    for (let i = 0; i < 5; i++) {
      expect(findNearestFree(wide(), { x: 4, y: 2 }, blocked, 4)).toEqual(first);
    }
  });
});
