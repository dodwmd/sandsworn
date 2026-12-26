import { describe, expect, it } from "vitest";
import { boxSelect, clickSelect, rayGroundCell, type ScreenPoint } from "../../src/render/picking";

describe("rayGroundCell", () => {
  it("hits the cell under a straight-down ray", () => {
    expect(rayGroundCell({ x: 3.5, y: 10, z: 4.2 }, { x: 0, y: -1, z: 0 }, 10, 10)).toEqual({
      x: 3,
      y: 4,
    });
  });

  it("follows an angled ray to the ground", () => {
    expect(rayGroundCell({ x: 0, y: 4, z: 0 }, { x: 1, y: -1, z: 2 }, 10, 10)).toEqual({
      x: 4,
      y: 8,
    });
  });

  it("returns null for rays pointing up or parallel to the ground", () => {
    expect(rayGroundCell({ x: 1, y: 5, z: 1 }, { x: 0, y: 1, z: 0 }, 10, 10)).toBeNull();
    expect(rayGroundCell({ x: 1, y: 5, z: 1 }, { x: 1, y: 0, z: 0 }, 10, 10)).toBeNull();
  });

  it("returns null when the ray lands off the map", () => {
    expect(rayGroundCell({ x: 12, y: 5, z: 1 }, { x: 0, y: -1, z: 0 }, 10, 10)).toBeNull();
    expect(rayGroundCell({ x: -0.5, y: 5, z: 1 }, { x: 0, y: -1, z: 0 }, 10, 10)).toBeNull();
    expect(rayGroundCell({ x: 1, y: 5, z: 10 }, { x: 0, y: -1, z: 0 }, 10, 10)).toBeNull();
  });
});

const points: ScreenPoint[] = [
  { id: 5, sx: 100, sy: 100, owner: 0 },
  { id: 2, sx: 104, sy: 100, owner: 1 },
  { id: 9, sx: 300, sy: 200, owner: 0 },
  { id: 7, sx: 150, sy: 120, owner: 0 },
];

describe("clickSelect", () => {
  it("returns the nearest entity within tolerance", () => {
    expect(clickSelect(points, 301, 201, 10)).toBe(9);
    expect(clickSelect(points, 103, 100, 10)).toBe(2);
  });

  it("breaks distance ties by lowest id", () => {
    expect(clickSelect(points, 102, 100, 10)).toBe(2);
  });

  it("returns null when nothing is within tolerance", () => {
    expect(clickSelect(points, 500, 500, 10)).toBeNull();
    expect(clickSelect([], 0, 0, 10)).toBeNull();
  });
});

describe("boxSelect", () => {
  it("returns sorted ids inside the rectangle", () => {
    expect(boxSelect(points, { x0: 90, y0: 90, x1: 160, y1: 130 })).toEqual([2, 5, 7]);
  });

  it("accepts any corner order", () => {
    const expected = [2, 5, 7];
    expect(boxSelect(points, { x0: 160, y0: 130, x1: 90, y1: 90 })).toEqual(expected);
    expect(boxSelect(points, { x0: 160, y0: 90, x1: 90, y1: 130 })).toEqual(expected);
    expect(boxSelect(points, { x0: 90, y0: 130, x1: 160, y1: 90 })).toEqual(expected);
  });

  it("filters by owner when asked", () => {
    expect(boxSelect(points, { x0: 90, y0: 90, x1: 160, y1: 130 }, { owner: 0 })).toEqual([5, 7]);
  });

  it("treats a rect below the drag threshold as a click", () => {
    const tiny = { x0: 101, y0: 101, x1: 103, y1: 102 };
    expect(boxSelect(points, tiny, { clickTolerancePx: 10 })).toEqual([2]);
    expect(boxSelect(points, tiny, { clickTolerancePx: 10, owner: 0 })).toEqual([5]);
    expect(boxSelect(points, { x0: 500, y0: 500, x1: 501, y1: 501 })).toEqual([]);
  });
});
