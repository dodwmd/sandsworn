import { describe, expect, it } from "vitest";
import { claimNearestFree, findNearestFree } from "../../src/sim/nearestFree";
import { Rng } from "../../src/sim/rng";
import { Grid } from "../../src/sim/terrain";
import { allQueries, bruteForceNearest } from "./support/bruteForceNearest";
import { CallRecorder } from "./support/callRecorder";
import { CountingGrid } from "./support/countingGrid";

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

  it("returns null for a start outside the grid on every side", () => {
    const outside = [
      { x: -1, y: 2 },
      { x: 9, y: 2 },
      { x: 4, y: -1 },
      { x: 4, y: 5 },
      { x: 20, y: 20 },
    ];
    for (const from of outside) {
      expect(findNearestFree(wide(), from, none, 16)).toBeNull();
    }
  });

  it("returns null for a non-integer or non-finite start", () => {
    const starts = [
      { x: 4.5, y: 2 },
      { x: 4, y: 2.5 },
      { x: Number.NaN, y: 2 },
      { x: 4, y: Number.NaN },
      { x: Number.POSITIVE_INFINITY, y: 2 },
      { x: 4, y: Number.NEGATIVE_INFINITY },
    ];
    for (const from of starts) {
      expect(findNearestFree(wide(), from, none, 3)).toBeNull();
    }
  });

  it("returns null for a NaN or negative maxRadius", () => {
    expect(findNearestFree(wide(), { x: 4, y: 2 }, none, Number.NaN)).toBeNull();
    expect(findNearestFree(wide(), { x: 4, y: 2 }, none, -1)).toBeNull();
  });

  it.each([2 ** 31, Number.POSITIVE_INFINITY, 2000])(
    "tests each cell exactly once on a fully blocked map with maxRadius %s",
    (maxRadius) => {
      const probe = new CallRecorder(() => true);
      const grid = new CountingGrid(9, 5, 1000);
      expect(findNearestFree(grid, { x: 4, y: 2 }, probe.predicate, maxRadius)).toBeNull();
      expect(probe.distinctCells).toBe(45);
      expect(probe.calls).toBe(45);
    },
  );

  it.each([
    { from: { x: 0, y: 0 }, calls: 54 },
    { from: { x: 2, y: 3 }, calls: 54 },
    { from: { x: 5, y: 8 }, calls: 54 },
  ])("tests each cell exactly once on a blocked 6x9 map from $from", ({ from, calls }) => {
    const probe = new CallRecorder(() => true);
    expect(findNearestFree(new Grid(6, 9), from, probe.predicate, 100)).toBeNull();
    expect(probe.distinctCells).toBe(54);
    expect(probe.calls).toBe(calls);
  });

  it("tests a free cell in the far corner of a non-square map after every other cell once", () => {
    const probe = new CallRecorder((x, y) => x !== 5 || y !== 8);
    expect(findNearestFree(new Grid(6, 9), { x: 0, y: 0 }, probe.predicate, 100)).toEqual({
      x: 5,
      y: 8,
    });
    expect(probe.distinctCells).toBe(54);
    expect(probe.calls).toBe(54);
  });

  it("tests blocked cells once each when the nearest free cell is at distance 3", () => {
    const probe = new CallRecorder((x, y) => x !== 7 || y !== 2);
    expect(findNearestFree(wide(), { x: 4, y: 2 }, probe.predicate, 8)).toEqual({ x: 7, y: 2 });
    expect(probe.distinctCells).toBe(31);
    expect(probe.calls).toBe(31);
  });

  it.each([2 ** 31, Number.POSITIVE_INFINITY, 2000])(
    "does not scan empty rings beyond the map edge with maxRadius %s",
    (maxRadius) => {
      const grid = new CountingGrid(9, 5, 1000);
      expect(findNearestFree(grid, { x: 4, y: 2 }, all, maxRadius)).toBeNull();
      expect(grid.reads).toBeLessThan(100);
    },
  );

  describe("edge distance in each direction", () => {
    const onlyFree =
      (fx: number, fy: number) =>
      (x: number, y: number): boolean =>
        x !== fx || y !== fy;

    it("reaches the left edge", () => {
      expect(findNearestFree(wide(), { x: 8, y: 2 }, onlyFree(0, 2), 8)).toEqual({ x: 0, y: 2 });
    });

    it("reaches the right edge", () => {
      expect(findNearestFree(wide(), { x: 0, y: 2 }, onlyFree(8, 2), 8)).toEqual({ x: 8, y: 2 });
    });

    it("reaches the bottom edge of a tall map", () => {
      expect(findNearestFree(new Grid(3, 8), { x: 1, y: 0 }, onlyFree(0, 7), 8)).toEqual({
        x: 0,
        y: 7,
      });
    });

    it("reaches the top edge of a tall map", () => {
      expect(findNearestFree(new Grid(3, 8), { x: 1, y: 7 }, onlyFree(0, 0), 8)).toEqual({
        x: 0,
        y: 0,
      });
    });
  });

  it("matches a brute-force reference on small maps", () => {
    const rng = new Rng(12345);
    const freeCounts: number[] = [];
    for (const [w, h] of [
      [1, 1],
      [2, 2],
      [1, 7],
      [7, 1],
      [9, 5],
      [4, 6],
      [3, 8],
    ]) {
      const walls = Array.from({ length: w * h }, () => rng.next() < 0.8);
      freeCounts.push(walls.filter((isWall) => !isWall).length);
      const blocked = (x: number, y: number): boolean => walls[y * w + x];
      for (const query of allQueries(w, h)) {
        const expected = bruteForceNearest(new Grid(w, h), query.from, blocked, query.radius);
        expect(findNearestFree(new Grid(w, h), query.from, blocked, query.radius)).toEqual(
          expected,
        );
      }
    }
    expect(freeCounts).toEqual([1, 1, 3, 2, 8, 7, 8]);
  });

  it("bounds the work for a huge radius when the start is free", () => {
    let calls = 0;
    const counting = (): boolean => {
      calls++;
      return false;
    };
    expect(findNearestFree(wide(), { x: 4, y: 2 }, counting, 2 ** 31)).toEqual({ x: 4, y: 2 });
    expect(calls).toBe(1);
  });

  it("never asks about off-map cells", () => {
    const grid = wide();
    const inside = (x: number, y: number): boolean => {
      expect(grid.inBounds(x, y)).toBe(true);
      return true;
    };
    expect(findNearestFree(grid, { x: 0, y: 0 }, inside, 50)).toBeNull();
    expect(findNearestFree(grid, { x: 8, y: 4 }, inside, 50)).toBeNull();
  });

  it("is deterministic across repeated calls", () => {
    const blocked = cells([4, 2], [3, 2], [5, 2]);
    const first = findNearestFree(wide(), { x: 4, y: 2 }, blocked, 4);
    for (let i = 0; i < 5; i++) {
      expect(findNearestFree(wide(), { x: 4, y: 2 }, blocked, 4)).toEqual(first);
    }
  });
});

describe("claimNearestFree", () => {
  it("returns the nearest cell not yet occupied and marks it occupied", () => {
    const grid = wide();
    const occupied = new Set<number>([grid.idx(4, 2)]);
    const first = claimNearestFree(grid, { x: 4, y: 2 }, occupied, 3);
    expect(first).toEqual({ x: 3, y: 1 });
    expect(occupied.has(grid.idx(3, 1))).toBe(true);
    expect(claimNearestFree(grid, { x: 4, y: 2 }, occupied, 3)).toEqual({ x: 4, y: 1 });
  });

  it("returns null and leaves the occupied set untouched when nothing is free", () => {
    const grid = new Grid(3, 3);
    const occupied = new Set<number>(Array.from({ length: 9 }, (_, i) => i));
    expect(claimNearestFree(grid, { x: 1, y: 1 }, occupied, 3)).toBeNull();
    expect(occupied.size).toBe(9);
  });
});
