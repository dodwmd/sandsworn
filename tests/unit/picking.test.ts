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
    expect(rayGroundCell({ x: 1, y: -2, z: 1 }, { x: 0, y: 1, z: 0 }, 10, 10)).toBeNull();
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

  it.each([
    { width: 4, height: 4, mode: "box" },
    { width: 4, height: 1, mode: "box" },
    { width: 1, height: 4, mode: "box" },
    { width: 3.5, height: 4, mode: "box" },
    { width: 4, height: 3.5, mode: "box" },
    { width: 100, height: 2, mode: "box" },
    { width: 2, height: 100, mode: "box" },
    { width: 3.5, height: 3.5, mode: "click" },
    { width: 3.5, height: 1, mode: "click" },
    { width: 1, height: 3.5, mode: "click" },
  ])("treats a $width x $height rect as a $mode", ({ width, height, mode }) => {
    const outsideButNearCenter: ScreenPoint[] = [{ id: 1, sx: 205, sy: 196, owner: 0 }];
    const rect = { x0: 200, y0: 200, x1: 200 + width, y1: 200 + height };
    expect(boxSelect(outsideButNearCenter, rect)).toEqual(mode === "click" ? [1] : []);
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

  it.each([
    { edge: "x0", sx: 10, sy: 50 },
    { edge: "x1", sx: 90, sy: 50 },
    { edge: "y0", sx: 50, sy: 20 },
    { edge: "y1", sx: 50, sy: 80 },
  ])("includes a point lying exactly on the $edge edge", ({ sx, sy }) => {
    expect(boxSelect([{ id: 1, sx, sy, owner: 0 }], { x0: 10, y0: 20, x1: 90, y1: 80 })).toEqual([
      1,
    ]);
  });

  it.each([
    { edge: "x0", sx: 9, sy: 50 },
    { edge: "x1", sx: 91, sy: 50 },
    { edge: "y0", sx: 50, sy: 19 },
    { edge: "y1", sx: 50, sy: 81 },
  ])("excludes a point just outside the $edge edge", ({ sx, sy }) => {
    expect(boxSelect([{ id: 1, sx, sy, owner: 0 }], { x0: 10, y0: 20, x1: 90, y1: 80 })).toEqual(
      [],
    );
  });
});
