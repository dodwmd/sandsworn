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
const SWEEP_STEP = 24;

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

const SAMPLE = 12;

function along(start: number, length: number): number[] {
  const inner = Array.from(
    { length: Math.ceil((length - 1) / SAMPLE) },
    (_, i) => start + i * SAMPLE,
  );
  return [...inner, start + length - 1];
}

function coveredSamples(area: PlayArea, spot: LabelSpot, size: LabelSize): number {
  const xs = along(spot.left, size.w);
  return along(spot.top, size.h).flatMap((y) => xs.filter((x) => !area.visible(x, y))).length;
}

const isClear = (area: PlayArea, spot: LabelSpot, size: LabelSize): boolean =>
  coveredSamples(area, spot, size) === 0;

function shown(spot: LabelSpot | undefined): LabelSpot {
  if (!spot) throw new Error("the label was hidden");
  return spot;
}

function shareOf(area: PlayArea, spot: LabelSpot, size: LabelSize): number {
  return coveredSamples(area, spot, size) / (along(0, size.w).length * along(0, size.h).length);
}

function onCursor(
  { sx, sy }: { sx: number; sy: number },
  spot: LabelSpot,
  size: LabelSize,
): boolean {
  return sx >= spot.left && sx < spot.left + size.w && sy >= spot.top && sy < spot.top + size.h;
}

function fitsWindow(screen: Screen, spot: LabelSpot, size: LabelSize): boolean {
  return (
    spot.left >= 0 &&
    spot.top >= 0 &&
    spot.left + size.w <= screen.width &&
    spot.top + size.h <= screen.height
  );
}

const FINE_STEP = 3;
const SMALL_OVERLAP = 0.3;
const HIDE_SHARE = 0.3;

function coveredShare(area: PlayArea, spot: LabelSpot, size: LabelSize): number {
  let covered = 0;
  let total = 0;
  for (let y = 0; y < size.h; y += FINE_STEP) {
    for (let x = 0; x < size.w; x += FINE_STEP) {
      total += 1;
      if (!area.visible(spot.left + x, spot.top + y)) covered += 1;
    }
  }
  return covered / total;
}

function pulledSpots(
  screen: Screen,
  { sx, sy }: { sx: number; sy: number },
  size: LabelSize,
): LabelSpot[] {
  const above = sy - 10 - size.h;
  const below = sy + 20;
  return [
    { left: sx, top: above },
    { left: sx - size.w, top: above },
    { left: sx, top: below },
    { left: sx - size.w, top: below },
  ].map((spot) => ({
    left: Math.max(0, Math.min(spot.left, screen.width - size.w)),
    top: Math.max(0, Math.min(spot.top, screen.height - size.h)),
  }));
}

function someSpotClear(
  screen: Screen,
  point: { sx: number; sy: number },
  size: LabelSize,
): boolean {
  const area = areaOf(screen);
  return pulledSpots(screen, point, size).some((spot) => isClear(area, spot, size));
}

function sweep(screen: Screen): { sx: number; sy: number }[] {
  const points: { sx: number; sy: number }[] = [];
  for (let sy = 0; sy < screen.height; sy += SWEEP_STEP) {
    for (let sx = 0; sx < screen.width; sx += SWEEP_STEP) points.push({ sx, sy });
  }
  return points;
}

function pointFailure(screen: Screen, point: { sx: number; sy: number }, size: LabelSize): boolean {
  const area = areaOf(screen);
  const spot = placeLabel(point, size, area, undefined);
  const pulled = pulledSpots(screen, point, size);
  const best = Math.min(...pulled.map((one) => coveredSamples(area, one, size)));
  const bestSpots = pulled.filter((one) => coveredSamples(area, one, size) === best);
  if (!spot) {
    const hideable =
      shareOf(area, bestSpots[0], size) > HIDE_SHARE ||
      bestSpots.some((one) => onCursor(point, one, size));
    return !hideable;
  }
  const clearMissed = someSpotClear(screen, point, size) && !isClear(area, spot, size);
  return (
    !fitsWindow(screen, spot, size) ||
    clearMissed ||
    coveredSamples(area, spot, size) !== best ||
    shareOf(area, spot, size) > HIDE_SHARE ||
    onCursor(point, spot, size)
  );
}

function sweepFailures(screen: Screen, size: LabelSize): string[] {
  return sweep(screen)
    .filter((point) => pointFailure(screen, point, size))
    .map((point) => `${String(point.sx)},${String(point.sy)}`);
}

describe.each(SCREENS)("placeLabel at $name", (screen) => {
  const area = areaOf(screen);
  const middle = { sx: screen.width / 2 - 200, sy: screen.height / 3 };

  it("puts the label above and right of the cursor on open ground", () => {
    expect(placeLabel(middle, SHORT, area, undefined)).toEqual({
      left: middle.sx,
      top: middle.sy - 10 - SHORT.h,
    });
  });

  it("flips to the left of the cursor beside the sidebar and stays clear of it", () => {
    const point = { sx: screen.side[0] - 6, sy: screen.height / 3 };
    const spot = shown(placeLabel(point, SHORT, area, undefined));
    expect(isClear(area, spot, SHORT)).toBe(true);
    expect(spot.left + SHORT.w).toBeLessThanOrEqual(point.sx);
  });

  it("sits clear above the speed control", () => {
    const point = { sx: 100, sy: screen.speed[1] - 3 };
    expect(isClear(area, shown(placeLabel(point, SHORT, area, undefined)), SHORT)).toBe(true);
  });

  const gap = { sx: 102, sy: (screen.speed[3] + screen.minimap[1]) / 2 };

  it("hides the label in the gap between the speed control and the minimap", () => {
    expect(someSpotClear(screen, gap, SHORT)).toBe(false);
    expect(placeLabel(gap, SHORT, area, undefined)).toBeUndefined();
  });

  it("keeps a previous spot that is beside the cursor and still fits", () => {
    const previous = { left: 102, top: screen.speed[1] - 34 };
    expect(placeLabel(gap, SHORT, area, previous)).toEqual(previous);
  });

  describe("beside the sidebar in the top strip, where no spot is clear", () => {
    const point = { sx: screen.side[0] + 30, sy: 8 };
    const previous = { left: screen.side[0] - SHORT.w - 4, top: 0 };

    it("has no clear spot for either text size", () => {
      expect(someSpotClear(screen, point, SHORT)).toBe(false);
      expect(someSpotClear(screen, point, LONG)).toBe(false);
    });

    it("keeps the previous spot while the text still fits there", () => {
      expect(isClear(area, previous, SHORT)).toBe(true);
      expect(placeLabel(point, SHORT, area, previous)).toEqual(previous);
    });

    it("drops the previous spot once the text has grown over the sidebar", () => {
      expect(isClear(area, previous, LONG)).toBe(false);
      expect(placeLabel(point, LONG, area, previous)).not.toEqual(previous);
    });
  });

  it("does not keep a previous spot far from the cursor", () => {
    const previous = { left: 100, top: 100 };
    const point = { sx: screen.side[0] + 20, sy: 6 };
    const spot = placeLabel(point, SHORT, area, previous);
    expect(spot).not.toEqual(previous);
    if (spot) expect(fitsWindow(screen, spot, SHORT)).toBe(true);
  });

  it("covers only a small part of the label in the top strip above the sidebar", () => {
    const spot = shown(placeLabel({ sx: screen.width - 2, sy: 10 }, SHORT, area, undefined));
    expect(coveredShare(area, spot, SHORT)).toBeLessThan(SMALL_OVERLAP);
  });

  it.each([50, 208])("hides the label in the strip below the minimap at x=%d", (sx) => {
    expect(placeLabel({ sx, sy: screen.height - 10 }, SHORT, area, undefined)).toBeUndefined();
  });

  it("hides the label where it would sit on the cursor in the strip above the sidebar", () => {
    const point = { sx: screen.width - 13, sy: 8 };
    expect(placeLabel(point, SHORT, area, undefined)).toBeUndefined();
  });

  it.each([48, 200])("hides the label in the strip right of the sidebar at y=%d", (sy) => {
    expect(placeLabel({ sx: screen.width - 3, sy }, SHORT, area, undefined)).toBeUndefined();
  });

  it.each([SHORT, LONG])(
    "stays in the window and covers no more than the best spot inside it (%o)",
    (size) => {
      expect(sweepFailures(screen, size)).toEqual([]);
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
  const near = (sx: number, sy: number): LabelSpot | undefined =>
    placeLabel({ sx, sy }, SHORT, strip, previous);

  it("keeps it while it is clear for the current text and the cursor is beside it", () => {
    expect(near(500, 140)).toEqual(previous);
  });

  it("drops it when the text grew and it is no longer clear", () => {
    expect(placeLabel({ sx: 500, sy: 140 }, LONG, strip, previous)).not.toEqual(previous);
  });

  it.each([
    ["right", 635, 110, 636],
    ["left", 370, 110, 369],
  ])("keeps it up to 50 px away on the %s and drops it beyond", (_side, keepX, y, dropX) => {
    expect(near(keepX, y)).toEqual(previous);
    expect(near(dropX, y)).not.toEqual(previous);
  });

  it.each([
    ["above", 500, 50, 49],
    ["below", 500, 171, 172],
  ])("keeps it up to 50 px %s and drops it beyond", (_side, x, keepY, dropY) => {
    expect(near(x, keepY)).toEqual(previous);
    expect(near(x, dropY)).not.toEqual(previous);
  });

  it("drops it when it covers exactly one sample", () => {
    const oneHole: PlayArea = {
      width: 1000,
      height: 600,
      visible: (x, y) => x >= 400 && x < 600 && !(x === 432 && y === 112),
    };
    const kept = placeLabel({ sx: 500, sy: 140 }, SHORT, oneHole, previous);
    expect(kept).not.toEqual(previous);
  });

  it("shows a label whose bottom edge is the row of the cursor", () => {
    const shelf: PlayArea = { width: 1000, height: 600, visible: (_x, y) => y < 40 };
    expect(placeLabel({ sx: 500, sy: SHORT.h }, SHORT, shelf, undefined)).toEqual({
      left: 500,
      top: 0,
    });
  });

  it("does not need a previous spot", () => {
    expect(placeLabel({ sx: 500, sy: 140 }, SHORT, strip, undefined)).not.toEqual(previous);
  });
});
