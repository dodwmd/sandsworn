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

  it("excludes the exact upper edge of the map", () => {
    expect(rayGroundCell({ x: 10, y: 5, z: 1 }, { x: 0, y: -1, z: 0 }, 10, 10)).toBeNull();
    expect(rayGroundCell({ x: 1, y: 5, z: 10 }, { x: 0, y: -1, z: 0 }, 10, 10)).toBeNull();
    expect(rayGroundCell({ x: 9.99, y: 5, z: 9.99 }, { x: 0, y: -1, z: 0 }, 10, 10)).toEqual({
      x: 9,
      y: 9,
    });
  });

  it("returns null for negative z", () => {
    expect(rayGroundCell({ x: 1, y: 5, z: -0.5 }, { x: 0, y: -1, z: 0 }, 10, 10)).toBeNull();
  });

  it("returns null for a ray that starts below the ground", () => {
    expect(rayGroundCell({ x: 1, y: -2, z: 1 }, { x: 0, y: -1, z: 0 }, 10, 10)).toBeNull();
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
    expect(clickSelect([...points].reverse(), 102, 100, 10)).toBe(2);
  });

  it("includes a point exactly at the tolerance distance", () => {
    expect(clickSelect(points, 300, 210, 10)).toBe(9);
    expect(clickSelect(points, 300, 211, 10)).toBeNull();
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

  it("treats a wide-but-short or tall-but-narrow rect as a box", () => {
    const spread: ScreenPoint[] = [
      { id: 1, sx: 10, sy: 51, owner: 0 },
      { id: 2, sx: 90, sy: 51, owner: 0 },
      { id: 3, sx: 51, sy: 10, owner: 0 },
      { id: 4, sx: 51, sy: 90, owner: 0 },
    ];
    expect(boxSelect(spread, { x0: 0, y0: 50, x1: 100, y1: 52 })).toEqual([1, 2]);
    expect(boxSelect(spread, { x0: 50, y0: 0, x1: 52, y1: 100 })).toEqual([3, 4]);
  });

  it("switches from click to box exactly at the default drag threshold", () => {
    const nearby: ScreenPoint[] = [{ id: 1, sx: 210, sy: 202, owner: 0 }];
    expect(boxSelect(nearby, { x0: 200, y0: 200, x1: 204, y1: 204 })).toEqual([]);
    expect(boxSelect(nearby, { x0: 200, y0: 200, x1: 203.5, y1: 203.5 })).toEqual([1]);
  });

  it("uses the default click tolerance when none is given", () => {
    const tiny = { x0: 200, y0: 200, x1: 201, y1: 201 };
    const at = (distance: number): ScreenPoint[] => [
      { id: 1, sx: 200.5 + distance, sy: 200.5, owner: 0 },
    ];
    expect(boxSelect(at(11), tiny)).toEqual([1]);
    expect(boxSelect(at(12), tiny)).toEqual([1]);
    expect(boxSelect(at(12.5), tiny)).toEqual([]);
  });

  it("includes points lying exactly on the box edge", () => {
    const edge: ScreenPoint[] = [
      { id: 1, sx: 10, sy: 50, owner: 0 },
      { id: 2, sx: 90, sy: 90, owner: 0 },
      { id: 3, sx: 91, sy: 50, owner: 0 },
    ];
    expect(boxSelect(edge, { x0: 10, y0: 10, x1: 90, y1: 90 })).toEqual([1, 2]);
  });
});
