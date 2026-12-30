import { describe, expect, it } from "vitest";
import { placeLabel, type LabelSize, type LabelSpot, type PlayArea } from "../../src/ui/placeLabel";

type Box = readonly [left: number, top: number, right: number, bottom: number];

interface Screen {
  readonly name: string;
  readonly width: number;
  readonly height: number;
  readonly side: Box;
  readonly minimap: Box;
  readonly toggle: Box;
  readonly speed: Box;
}

function screenOf(width: number, height: number): Screen {
  return {
    name: `${String(width)}x${String(height)}`,
    width,
    height,
    side: [width - 224, 16, width - 16, height - 72],
    minimap: [16, height - 212, 212, height - 16],
    toggle: [width - 56, height - 56, width - 16, height - 16],
    speed: [16, height - 245, 188, height - 216],
  };
}

const SCREENS = [
  screenOf(1280, 434),
  screenOf(1280, 577),
  screenOf(1280, 720),
  screenOf(1920, 1080),
];
const SHORT: LabelSize = { w: 165, h: 21 };
const LONG: LabelSize = { w: 247, h: 21 };
const SWEEP_STEP = 16;

const inside = (box: Box, x: number, y: number): boolean =>
  x >= box[0] && x < box[2] && y >= box[1] && y < box[3];

function areaOf(screen: Screen): PlayArea {
  const boxes = [screen.side, screen.minimap, screen.toggle, screen.speed];
  return {
    width: screen.width,
    height: screen.height,
    visible: (x, y) =>
      x >= 0 &&
      y >= 0 &&
      x < screen.width &&
      y < screen.height &&
      !boxes.some((box) => inside(box, x, y)),
  };
}

function cornersVisible(area: PlayArea, spot: LabelSpot, size: LabelSize): boolean {
  return [
    [spot.left, spot.top],
    [spot.left + size.w - 1, spot.top],
    [spot.left, spot.top + size.h - 1],
    [spot.left + size.w - 1, spot.top + size.h - 1],
  ].every(([x, y]) => area.visible(x, y));
}

function fitsWindow(screen: Screen, spot: LabelSpot, size: LabelSize): boolean {
  return (
    spot.left >= 0 &&
    spot.top >= 0 &&
    spot.left + size.w <= screen.width &&
    spot.top + size.h <= screen.height
  );
}

function sweep(screen: Screen): { sx: number; sy: number }[] {
  const points: { sx: number; sy: number }[] = [];
  for (let sy = 0; sy < screen.height; sy += SWEEP_STEP) {
    for (let sx = 0; sx < screen.width; sx += SWEEP_STEP) points.push({ sx, sy });
  }
  return points;
}

describe.each(SCREENS)("placeLabel at $name", (screen) => {
  const area = areaOf(screen);
  const middle = { sx: screen.width / 2 - 200, sy: screen.height / 3 };

  it("puts the label above and right of the cursor on open ground", () => {
    const placed = placeLabel(middle, SHORT, area, undefined);
    expect(placed).toEqual({
      spot: { left: middle.sx, top: middle.sy - 10 - SHORT.h },
      clear: true,
    });
  });

  it("flips to the left of the cursor beside the sidebar and stays clear of it", () => {
    const point = { sx: screen.side[0] - 6, sy: screen.height / 3 };
    const placed = placeLabel(point, SHORT, area, undefined);
    expect(placed.clear).toBe(true);
    expect(placed.spot.left + SHORT.w).toBeLessThanOrEqual(point.sx);
  });

  it("sits clear above the speed control", () => {
    const point = { sx: 100, sy: screen.speed[1] - 3 };
    const placed = placeLabel(point, SHORT, area, undefined);
    expect(placed.clear).toBe(true);
    expect(cornersVisible(area, placed.spot, SHORT)).toBe(true);
  });

  const gap = { sx: 102, sy: (screen.speed[3] + screen.minimap[1]) / 2 };

  it("has no clear spot in the gap between the speed control and the minimap", () => {
    const placed = placeLabel(gap, SHORT, area, undefined);
    expect(placed.clear).toBe(false);
    expect(fitsWindow(screen, placed.spot, SHORT)).toBe(true);
  });

  it("keeps a previous clear spot that is beside the cursor and still fits", () => {
    const previous = { left: 102, top: screen.speed[1] - 34 };
    const placed = placeLabel(gap, SHORT, area, previous);
    expect(placed).toEqual({ spot: previous, clear: true });
  });

  it("does not keep a previous spot when the text has grown and would now be covered", () => {
    const left = screen.side[0] - SHORT.w - 4;
    const previous = { left, top: screen.height / 3 };
    const point = { sx: screen.side[0] - 10, sy: screen.height / 3 + SHORT.h + 12 };
    expect(cornersVisible(area, previous, SHORT)).toBe(true);
    expect(cornersVisible(area, previous, LONG)).toBe(false);
    const placed = placeLabel(point, LONG, area, previous);
    expect(placed.spot).not.toEqual(previous);
    expect(fitsWindow(screen, placed.spot, LONG)).toBe(true);
  });

  it("does not keep a previous spot far from the cursor", () => {
    const previous = { left: 100, top: 100 };
    const point = { sx: screen.side[0] + 20, sy: 6 };
    const placed = placeLabel(point, SHORT, area, previous);
    expect(placed.spot).not.toEqual(previous);
    expect(fitsWindow(screen, placed.spot, SHORT)).toBe(true);
  });

  it.each([SHORT, LONG])(
    "never leaves the window and reports clear only when it is (%o)",
    (size) => {
      for (const point of sweep(screen)) {
        const placed = placeLabel(point, size, area, undefined);
        expect(fitsWindow(screen, placed.spot, size)).toBe(true);
        if (placed.clear) expect(cornersVisible(area, placed.spot, size)).toBe(true);
      }
    },
  );
});

describe("placeLabel keeping the previous spot", () => {
  const strip: PlayArea = {
    width: 1000,
    height: 600,
    visible: (x) => x >= 400 && x < 600,
  };
  const previous = { left: 420, top: 100 };
  const near = (sx: number, sy: number): ReturnType<typeof placeLabel> =>
    placeLabel({ sx, sy }, SHORT, strip, previous);

  it("keeps it while it is clear for the current text and the cursor is beside it", () => {
    expect(near(500, 140)).toEqual({ spot: previous, clear: true });
  });

  it("drops it when the text grew and it is no longer clear", () => {
    expect(placeLabel({ sx: 500, sy: 140 }, LONG, strip, previous).spot).not.toEqual(previous);
  });

  it.each([
    ["right", 635, 110, 636],
    ["left", 370, 110, 369],
  ])("keeps it up to 50 px away on the %s and drops it beyond", (_side, keepX, y, dropX) => {
    expect(near(keepX, y).spot).toEqual(previous);
    expect(near(dropX, y).spot).not.toEqual(previous);
  });

  it.each([
    ["above", 500, 50, 49],
    ["below", 500, 171, 172],
  ])("keeps it up to 50 px %s and drops it beyond", (_side, x, keepY, dropY) => {
    expect(near(x, keepY).spot).toEqual(previous);
    expect(near(x, dropY).spot).not.toEqual(previous);
  });

  it("does not need a previous spot", () => {
    expect(placeLabel({ sx: 500, sy: 140 }, SHORT, strip, undefined).clear).toBe(false);
  });
});
