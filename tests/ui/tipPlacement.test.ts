import { describe, expect, it } from "vitest";
import { placeTip, TIP_OFFSET } from "../../src/ui/tipPlacement";

const AREA = { left: 100, top: 50, right: 500, bottom: 350 };
const SIZE = { width: 120, height: 60 };

describe("placeTip", () => {
  it("sits down and to the right of the pointer", () => {
    expect(placeTip({ x: 200, y: 100 }, SIZE, AREA)).toEqual({
      x: 200 + TIP_OFFSET,
      y: 100 + TIP_OFFSET,
    });
  });

  it("flips to the left of the pointer at the right edge", () => {
    const at = placeTip({ x: 490, y: 100 }, SIZE, AREA);
    expect(at.x + SIZE.width).toBeLessThanOrEqual(AREA.right);
    expect(at.x + SIZE.width).toBeLessThanOrEqual(490);
  });

  it("flips above the pointer at the bottom edge", () => {
    const at = placeTip({ x: 200, y: 345 }, SIZE, AREA);
    expect(at.y + SIZE.height).toBeLessThanOrEqual(345);
    expect(at.y).toBeGreaterThanOrEqual(AREA.top);
  });

  it("stays inside the area in every corner", () => {
    const corners = [
      { x: AREA.left, y: AREA.top },
      { x: AREA.right, y: AREA.top },
      { x: AREA.left, y: AREA.bottom },
      { x: AREA.right, y: AREA.bottom },
    ];
    for (const corner of corners) {
      const at = placeTip(corner, SIZE, AREA);
      expect(at.x).toBeGreaterThanOrEqual(AREA.left);
      expect(at.y).toBeGreaterThanOrEqual(AREA.top);
      expect(at.x + SIZE.width).toBeLessThanOrEqual(AREA.right);
      expect(at.y + SIZE.height).toBeLessThanOrEqual(AREA.bottom);
    }
  });

  it("pins to the top left when the tip is larger than the area", () => {
    const at = placeTip({ x: 300, y: 200 }, { width: 900, height: 900 }, AREA);
    expect(at).toEqual({ x: AREA.left, y: AREA.top });
  });
});
