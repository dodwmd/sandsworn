export interface Vec3 {
  x: number;
  y: number;
  z: number;
}

export interface Cell {
  x: number;
  y: number;
}

interface GroundPoint {
  x: number;
  z: number;
}

export interface ScreenPoint {
  id: number;
  sx: number;
  sy: number;
  owner: number;
}

export interface ScreenRect {
  x0: number;
  y0: number;
  x1: number;
  y1: number;
}

export interface BoxSelectOptions {
  owner?: number;
  dragThresholdPx?: number;
  clickTolerancePx?: number;
}

const DEFAULT_DRAG_THRESHOLD_PX = 4;
const DEFAULT_CLICK_TOLERANCE_PX = 12;

function groundHit(origin: Vec3, dir: Vec3): GroundPoint | null {
  const t = -origin.y / dir.y;
  const reachable = dir.y < 0 && t >= 0;
  return reachable ? { x: origin.x + dir.x * t, z: origin.z + dir.z * t } : null;
}

function isOnMap(hit: GroundPoint, width: number, height: number): boolean {
  return hit.x >= 0 && hit.z >= 0 && hit.x < width && hit.z < height;
}

export function rayGroundCell(origin: Vec3, dir: Vec3, width: number, height: number): Cell | null {
  const hit = groundHit(origin, dir);
  const onMap = hit !== null && isOnMap(hit, width, height);
  return onMap ? { x: Math.floor(hit.x), y: Math.floor(hit.z) } : null;
}

function squaredDistance(point: ScreenPoint, sx: number, sy: number): number {
  const dx = point.sx - sx;
  const dy = point.sy - sy;
  return dx * dx + dy * dy;
}

function isNearer(candidate: ScreenPoint, best: ScreenPoint, sx: number, sy: number): boolean {
  const difference = squaredDistance(candidate, sx, sy) - squaredDistance(best, sx, sy);
  return difference < 0 || (difference === 0 && candidate.id < best.id);
}

export function clickSelect(
  points: readonly ScreenPoint[],
  sx: number,
  sy: number,
  tolerancePx: number,
): number | null {
  let best: ScreenPoint | null = null;
  for (const point of points) {
    if (squaredDistance(point, sx, sy) > tolerancePx * tolerancePx) continue;
    if (best === null || isNearer(point, best, sx, sy)) best = point;
  }
  return best?.id ?? null;
}

export function normalizeRect(rect: ScreenRect): ScreenRect {
  return {
    x0: Math.min(rect.x0, rect.x1),
    y0: Math.min(rect.y0, rect.y1),
    x1: Math.max(rect.x0, rect.x1),
    y1: Math.max(rect.y0, rect.y1),
  };
}

function isClickSized(rect: ScreenRect, thresholdPx: number): boolean {
  return rect.x1 - rect.x0 < thresholdPx && rect.y1 - rect.y0 < thresholdPx;
}

export function isDragBox(
  rect: ScreenRect,
  thresholdPx: number = DEFAULT_DRAG_THRESHOLD_PX,
): boolean {
  return !isClickSized(normalizeRect(rect), thresholdPx);
}

function isInside(point: ScreenPoint, rect: ScreenRect): boolean {
  return point.sx >= rect.x0 && point.sx <= rect.x1 && point.sy >= rect.y0 && point.sy <= rect.y1;
}

export function boxSelect(
  points: readonly ScreenPoint[],
  rect: ScreenRect,
  options: BoxSelectOptions = {},
): number[] {
  const candidates =
    options.owner === undefined ? points : points.filter((p) => p.owner === options.owner);
  const box = normalizeRect(rect);
  if (isClickSized(box, options.dragThresholdPx ?? DEFAULT_DRAG_THRESHOLD_PX)) {
    const id = clickSelect(
      candidates,
      (box.x0 + box.x1) / 2,
      (box.y0 + box.y1) / 2,
      options.clickTolerancePx ?? DEFAULT_CLICK_TOLERANCE_PX,
    );
    return id === null ? [] : [id];
  }
  return candidates
    .filter((p) => isInside(p, box))
    .map((p) => p.id)
    .sort((a, b) => a - b);
}
