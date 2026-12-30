import type { PixelPoint } from "./canvasPointer";

export interface LabelSize {
  readonly w: number;
  readonly h: number;
}

export interface LabelSpot {
  readonly left: number;
  readonly top: number;
}

export interface PlayArea {
  readonly width: number;
  readonly height: number;
  visible(x: number, y: number): boolean;
}

export interface PlacedLabel {
  readonly spot: LabelSpot;
  readonly clear: boolean;
}

const CURSOR_GAP = 10;
const SAMPLE_STEP = 12;
const MAX_DRIFT = 5 * CURSOR_GAP;

function spotsAround({ sx, sy }: PixelPoint, size: LabelSize): LabelSpot[] {
  const above = sy - CURSOR_GAP - size.h;
  const below = sy + CURSOR_GAP * 2;
  return [
    { left: sx, top: above },
    { left: sx - size.w, top: above },
    { left: sx, top: below },
    { left: sx - size.w, top: below },
  ];
}

function along(start: number, length: number): number[] {
  const inner = Array.from(
    { length: Math.ceil((length - 1) / SAMPLE_STEP) },
    (_, step) => start + step * SAMPLE_STEP,
  );
  return [...inner, start + length - 1];
}

function coveredPoints(area: PlayArea, spot: LabelSpot, size: LabelSize): number {
  const xs = along(spot.left, size.w);
  const ys = along(spot.top, size.h);
  return ys.flatMap((y) => xs.filter((x) => !area.visible(x, y))).length;
}

function clampedInside(area: PlayArea, spot: LabelSpot, size: LabelSize): LabelSpot {
  return {
    left: Math.max(0, Math.min(spot.left, area.width - size.w)),
    top: Math.max(0, Math.min(spot.top, area.height - size.h)),
  };
}

function besideCursor({ sx, sy }: PixelPoint, spot: LabelSpot, size: LabelSize): boolean {
  return (
    sx >= spot.left - MAX_DRIFT &&
    sx <= spot.left + size.w + MAX_DRIFT &&
    sy >= spot.top - MAX_DRIFT &&
    sy <= spot.top + size.h + MAX_DRIFT
  );
}

function reusable(
  previous: LabelSpot | undefined,
  point: PixelPoint,
  size: LabelSize,
  area: PlayArea,
): previous is LabelSpot {
  return (
    previous !== undefined &&
    besideCursor(point, previous, size) &&
    coveredPoints(area, previous, size) === 0
  );
}

export function placeLabel(
  point: PixelPoint,
  size: LabelSize,
  area: PlayArea,
  previous: LabelSpot | undefined,
): PlacedLabel {
  const ranked = spotsAround(point, size).map((spot) => ({
    spot,
    covered: coveredPoints(area, spot, size),
  }));
  const best = ranked.reduce(
    (kept, next) => (next.covered < kept.covered ? next : kept),
    ranked[0],
  );
  if (best.covered === 0) return { spot: clampedInside(area, best.spot, size), clear: true };
  if (reusable(previous, point, size, area)) return { spot: previous, clear: true };
  return { spot: clampedInside(area, best.spot, size), clear: false };
}
