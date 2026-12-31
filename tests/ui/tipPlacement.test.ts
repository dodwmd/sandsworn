import { describe, expect, it } from "vitest";
import { placeTip, TIP_OFFSET, type TipArea, type TipPoint } from "../../src/ui/tipPlacement";

const AREA = { left: 100, top: 50, right: 500, bottom: 350 };
const SIZE = { width: 120, height: 60 };
const NONE: never[] = [];

function placed(pointer: TipPoint, covered: readonly TipArea[] = NONE, area = AREA): TipPoint {
  const at = placeTip(pointer, SIZE, area, covered);
  if (!at) throw new Error("the tip was hidden");
  return at;
}

const intersects = (at: TipPoint, hud: TipArea): boolean =>
  at.x < hud.right &&
  at.x + SIZE.width > hud.left &&
  at.y < hud.bottom &&
  at.y + SIZE.height > hud.top;

describe("placeTip", () => {
  it("sits down and to the right of the pointer", () => {
    expect(placed({ x: 200, y: 100 })).toEqual({ x: 200 + TIP_OFFSET, y: 100 + TIP_OFFSET });
  });

  it("keeps the usual spot when the tip ends exactly on the edge of the area", () => {
    const pointer = AREA.right - SIZE.width - TIP_OFFSET;
    expect(placed({ x: pointer, y: 100 }).x).toBe(pointer + TIP_OFFSET);
    expect(placed({ x: pointer + 1, y: 100 }).x).toBe(pointer + 1 - TIP_OFFSET - SIZE.width);
  });

  it("flips to the left of the pointer at the right edge, a gap from the cursor", () => {
    const at = placed({ x: 490, y: 100 });
    expect(at.x + SIZE.width).toBeLessThanOrEqual(AREA.right);
    expect(at.x + SIZE.width).toBeLessThanOrEqual(490 - TIP_OFFSET);
  });

  it("flips above the pointer at the bottom edge, a gap from the cursor", () => {
    const at = placed({ x: 200, y: 345 });
    expect(at.y + SIZE.height).toBeLessThanOrEqual(345 - TIP_OFFSET);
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
      const at = placed(corner);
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

  it("lands on whole pixels and never ends past the bottom edge when the height is fractional", () => {
    const size = { width: 120, height: 26.25 };
    const blockAbove = { left: 0, top: 0, right: 600, bottom: 320 };
    const at = placeTip({ x: 200.3, y: 345.9 }, size, AREA, [blockAbove]);
    expect(at).toBeDefined();
    expect(Number.isInteger(at?.x)).toBe(true);
    expect(Number.isInteger(at?.y)).toBe(true);
    expect((at?.y ?? 0) + size.height).toBeLessThanOrEqual(AREA.bottom);
  });

  describe("beside HUD boxes", () => {
    it("prefers the sideways flip to the upward flip when both are free", () => {
      const spot = { left: 316, top: 116, right: 340, bottom: 130 };
      expect(placed({ x: 300, y: 100 }, [spot])).toEqual({ x: 164, y: 116 });
    });

    it("treats a one pixel overlap as covering", () => {
      const corner = { left: 435, top: 175, right: 600, bottom: 400 };
      expect(placed({ x: 300, y: 100 }, [corner])).not.toEqual({ x: 316, y: 116 });
    });

    it("flips left of the pointer, a gap from it, when the right side is a HUD panel", () => {
      const panel = { left: 300, top: 0, right: 500, bottom: 400 };
      const at = placed({ x: 280, y: 100 }, [panel]);
      expect(intersects(at, panel)).toBe(false);
      expect(at.x + SIZE.width).toBeLessThanOrEqual(280 - TIP_OFFSET);
    });

    it("moves above the pointer, a gap from it, when the bottom edge is a HUD box", () => {
      const strip = { left: 0, top: 300, right: 600, bottom: 400 };
      const at = placed({ x: 200, y: 280 }, [strip]);
      expect(intersects(at, strip)).toBe(false);
      expect(at.y + SIZE.height).toBeLessThanOrEqual(280 - TIP_OFFSET);
    });

    it("keeps the usual spot when the HUD is elsewhere", () => {
      const far = { left: 450, top: 300, right: 500, bottom: 350 };
      expect(placed({ x: 200, y: 100 }, [far])).toEqual({
        x: 200 + TIP_OFFSET,
        y: 100 + TIP_OFFSET,
      });
    });

    it("touching a HUD box is not covering it", () => {
      const touching = { left: 216 + SIZE.width, top: 0, right: 600, bottom: 400 };
      expect(placed({ x: 200, y: 100 }, [touching])).toEqual({ x: 216, y: 116 });
    });
  });

  describe("in a gutter between a HUD box and the edge of the area", () => {
    const left = { left: 100, top: 200, right: 300, bottom: 350 };
    const right = { left: 400, top: 50, right: 500, bottom: 350 };
    const bottom = { left: 100, top: 330, right: 500, bottom: 350 };

    it("hides when the pointer is in the 16 px gutter on the left and both sides are covered", () => {
      const wide = { left: 100, top: 0, right: 600, bottom: 400 };
      const panel = { left: 116, top: 0, right: 600, bottom: 400 };
      expect(placeTip({ x: 108, y: 100 }, SIZE, AREA, [panel])).toBeUndefined();
      expect(placeTip({ x: 108, y: 100 }, SIZE, AREA, [wide])).toBeUndefined();
    });

    it("hides in the gutter beside a panel that runs to the right edge of the area", () => {
      const panel = { left: 380, top: 0, right: 520, bottom: 400 };
      expect(placeTip({ x: 492, y: 120 }, SIZE, AREA, [panel])).toBeUndefined();
    });

    it("hides in the gutter below a box at the bottom edge of the area", () => {
      const toggle = { left: 0, top: 0, right: 600, bottom: 340 };
      expect(placeTip({ x: 300, y: 345 }, SIZE, AREA, [toggle])).toBeUndefined();
    });

    it("hides when the pointer is in the corner gutter between two HUD boxes", () => {
      const both = [left, right, bottom, { left: 0, top: 0, right: 600, bottom: 60 }];
      expect(placeTip({ x: 350, y: 300 }, SIZE, AREA, both)).toBeUndefined();
    });

    it("shows when only the edge side is covered, on the free side of the pointer", () => {
      const edge = { left: 0, top: 0, right: 116, bottom: 400 };
      const at = placed({ x: 108, y: 100 }, [edge]);
      expect(intersects(at, edge)).toBe(false);
    });
  });
});
