import { describe, expect, it } from "vitest";
import { ghostIsValid, ghostOf } from "../../src/render/ghost";
import type { PlacementArea } from "../../src/render/ghost";
import { tileArea } from "./support/tileArea";

function area(width: number, height: number, blocked: readonly string[] = []): PlacementArea {
  return tileArea(width, height, (x, y) => !blocked.includes(`${x},${y}`));
}

describe("ghostOf", () => {
  it("lists cells of a non-square footprint in row-major order", () => {
    const { cells } = ghostOf(area(10, 10), { w: 3, h: 2 }, 4, 5);
    expect(cells.map((c) => [c.x, c.y])).toEqual([
      [4, 5],
      [5, 5],
      [6, 5],
      [4, 6],
      [5, 6],
      [6, 6],
    ]);
  });

  it("marks only the blocked cell invalid", () => {
    const { cells } = ghostOf(area(10, 10, ["5,6"]), { w: 3, h: 2 }, 4, 5);
    expect(cells.filter((c) => !c.valid).map((c) => [c.x, c.y])).toEqual([[5, 6]]);
    expect(cells).toHaveLength(6);
  });

  it("marks cells beyond the right and bottom edge invalid without asking the rules", () => {
    const asked: string[] = [];
    const probe = tileArea(6, 4, (x, y) => {
      asked.push(`${x},${y}`);
      return true;
    });
    const { cells } = ghostOf(probe, { w: 3, h: 2 }, 4, 3);
    expect(cells.map((c) => c.valid)).toEqual([true, true, false, false, false, false]);
    expect(asked).toEqual(["4,3", "5,3"]);
  });

  it("marks cells left of and above the grid invalid", () => {
    const { cells } = ghostOf(area(6, 4), { w: 2, h: 2 }, -1, -1);
    expect(cells.map((c) => c.valid)).toEqual([false, false, false, true]);
  });

  it("keeps the last in-bounds row and column valid", () => {
    const { cells } = ghostOf(area(6, 4), { w: 2, h: 2 }, 4, 2);
    expect(cells.every((c) => c.valid)).toBe(true);
  });
});

describe("ghostIsValid", () => {
  it("requires every cell valid", () => {
    expect(ghostIsValid(ghostOf(area(8, 8), { w: 2, h: 3 }, 1, 1).cells)).toBe(true);
    expect(ghostIsValid(ghostOf(area(8, 8, ["2,3"]), { w: 2, h: 3 }, 1, 1).cells)).toBe(false);
  });

  it("is false for an empty ghost", () => {
    expect(ghostIsValid([])).toBe(false);
  });
});

describe("ghostOf integer guard", () => {
  it.each([
    [2.5, 3, 1, 1],
    [2, 3.5, 1, 1],
    [2, 3, 1.5, 1],
    [2, 3, 1, 1.5],
    [Number.NaN, 3, 1, 1],
    [2, Number.POSITIVE_INFINITY, 1, 1],
    [2, 3, 1, Number.POSITIVE_INFINITY],
  ])("returns no cells for x=%s y=%s w=%s h=%s", (x, y, w, h) => {
    const { cells } = ghostOf(area(8, 8), { w, h }, x, y);
    expect(cells).toEqual([]);
    expect(ghostIsValid(cells)).toBe(false);
  });

  it("keeps negative zero as a valid cell", () => {
    expect(ghostIsValid(ghostOf(area(8, 8), { w: 1, h: 1 }, -0, -0).cells)).toBe(true);
  });
});
