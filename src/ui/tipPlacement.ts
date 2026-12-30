export interface TipPoint {
  readonly x: number;
  readonly y: number;
}

export interface TipSize {
  readonly width: number;
  readonly height: number;
}

export interface TipArea {
  readonly left: number;
  readonly top: number;
  readonly right: number;
  readonly bottom: number;
}

export const TIP_OFFSET = 16;

function clamp(start: number, extent: number, low: number, high: number): number {
  return Math.max(low, Math.min(start, high - extent));
}

function options(pointer: number, extent: number, low: number, high: number): number[] {
  const after = pointer + TIP_OFFSET;
  const before = pointer - TIP_OFFSET - extent;
  const starts = after + extent <= high ? [after, before] : [before, after];
  return starts.map((start) => clamp(start, extent, low, high));
}

function overlapArea(left: number, top: number, size: TipSize, hud: TipArea): number {
  const across = Math.min(left + size.width, hud.right) - Math.max(left, hud.left);
  const down = Math.min(top + size.height, hud.bottom) - Math.max(top, hud.top);
  return Math.max(0, across) * Math.max(0, down);
}

function covering(at: TipPoint, size: TipSize, covered: readonly TipArea[]): number {
  return covered.reduce((sum, hud) => sum + overlapArea(at.x, at.y, size, hud), 0);
}

export function placeTip(
  pointer: TipPoint,
  size: TipSize,
  area: TipArea,
  covered: readonly TipArea[],
): TipPoint {
  const xs = options(pointer.x, size.width, area.left, area.right);
  const ys = options(pointer.y, size.height, area.top, area.bottom);
  const candidates = ys.flatMap((y) => xs.map((x) => ({ x, y })));
  const costs = candidates.map((at) => covering(at, size, covered));
  return candidates[costs.indexOf(Math.min(...costs))];
}
