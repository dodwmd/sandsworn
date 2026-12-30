import { describe, expect, it } from "vitest";
import { placeTip, TIP_OFFSET } from "../../src/ui/tipPlacement";

const AREA = { left: 100, top: 50, right: 500, bottom: 350 };
const SIZE = { width: 120, height: 60 };
const NONE: never[] = [];

describe("placeTip", () => {
  it("sits down and to the right of the pointer", () => {
    expect(placeTip({ x: 200, y: 100 }, SIZE, AREA, NONE)).toEqual({
      x: 200 + TIP_OFFSET,
      y: 100 + TIP_OFFSET,
    });
  });

  it("flips to the left of the pointer at the right edge", () => {
    const at = placeTip({ x: 490, y: 100 }, SIZE, AREA, NONE);
    expect(at.x + SIZE.width).toBeLessThanOrEqual(AREA.right);
    expect(at.x + SIZE.width).toBeLessThanOrEqual(490);
  });

  it("flips above the pointer at the bottom edge", () => {
    const at = placeTip({ x: 200, y: 345 }, SIZE, AREA, NONE);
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
      const at = placeTip(corner, SIZE, AREA, NONE);
      expect(at.x).toBeGreaterThanOrEqual(AREA.left);
      expect(at.y).toBeGreaterThanOrEqual(AREA.top);
      expect(at.x + SIZE.width).toBeLessThanOrEqual(AREA.right);
      expect(at.y + SIZE.height).toBeLessThanOrEqual(AREA.bottom);
    }
  });

  it("pins to the top left when the tip is larger than the area", () => {
    const at = placeTip({ x: 300, y: 200 }, { width: 900, height: 900 }, AREA, NONE);
    expect(at).toEqual({ x: AREA.left, y: AREA.top });
  });

  describe("beside HUD boxes", () => {
    const intersects = (at: { x: number; y: number }, hud: typeof AREA): boolean =>
      at.x < hud.right &&
      at.x + SIZE.width > hud.left &&
      at.y < hud.bottom &&
      at.y + SIZE.height > hud.top;

    it("flips left of the pointer when the right side is a HUD panel", () => {
      const panel = { left: 300, top: 0, right: 500, bottom: 400 };
      const at = placeTip({ x: 280, y: 100 }, SIZE, AREA, [panel]);
      expect(intersects(at, panel)).toBe(false);
      expect(at.x + SIZE.width).toBeLessThanOrEqual(280);
    });

    it("moves above the pointer when the bottom edge is a HUD box", () => {
      const strip = { left: 0, top: 300, right: 600, bottom: 400 };
      const at = placeTip({ x: 200, y: 280 }, SIZE, AREA, [strip]);
      expect(intersects(at, strip)).toBe(false);
      expect(at.y + SIZE.height).toBeLessThanOrEqual(280);
    });

    it("keeps the usual spot when the HUD is elsewhere", () => {
      const far = { left: 450, top: 300, right: 500, bottom: 350 };
      expect(placeTip({ x: 200, y: 100 }, SIZE, AREA, [far])).toEqual({
        x: 200 + TIP_OFFSET,
        y: 100 + TIP_OFFSET,
      });
    });

    it("takes the spot with the least HUD under it when every flip is covered", () => {
      const hud = [
        { left: 0, top: 0, right: 600, bottom: 90 },
        { left: 0, top: 110, right: 600, bottom: 400 },
      ];
      const at = placeTip({ x: 200, y: 100 }, SIZE, AREA, hud);
      expect(at).toEqual({ x: 200 + TIP_OFFSET, y: AREA.top });
    });
  });
});
