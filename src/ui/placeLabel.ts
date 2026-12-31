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

interface RankedSpot {
  readonly spot: LabelSpot;
  readonly covered: number;
  readonly moved: number;
}

const CURSOR_GAP = 10;
const SAMPLE_STEP = 12;
const MAX_DRIFT = 5 * CURSOR_GAP;
const HIDE_ABOVE_SHARE = 0.3;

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

function sampleCount(size: LabelSize): number {
  return along(0, size.w).length * along(0, size.h).length;
}

function coversCursor({ sx, sy }: PixelPoint, spot: LabelSpot, size: LabelSize): boolean {
  return sx >= spot.left && sx < spot.left + size.w && sy >= spot.top && sy < spot.top + size.h;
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

function displacement(raw: LabelSpot, pulled: LabelSpot): number {
  return Math.abs(raw.left - pulled.left) + Math.abs(raw.top - pulled.top);
}

function rankedSpots(point: PixelPoint, size: LabelSize, area: PlayArea): RankedSpot[] {
  return spotsAround(point, size).map((raw) => {
    const spot = clampedInside(area, raw, size);
    return { spot, covered: coveredPoints(area, spot, size), moved: displacement(raw, spot) };
  });
}

function better(next: RankedSpot, kept: RankedSpot): boolean {
  return next.covered < kept.covered || (next.covered === kept.covered && next.moved < kept.moved);
}

export function placeLabel(
  point: PixelPoint,
  size: LabelSize,
  area: PlayArea,
  previous: LabelSpot | undefined,
): LabelSpot | undefined {
  const ranked = rankedSpots(point, size, area);
  const best = ranked.reduce((kept, next) => (better(next, kept) ? next : kept), ranked[0]);
  if (best.covered > 0 && reusable(previous, point, size, area)) return previous;
  const tooCovered = best.covered / sampleCount(size) > HIDE_ABOVE_SHARE;
  return tooCovered || coversCursor(point, best.spot, size) ? undefined : best.spot;
}
