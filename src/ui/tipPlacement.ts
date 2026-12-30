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

function along(pointer: number, extent: number, low: number, high: number): number {
  const after = pointer + TIP_OFFSET;
  const start = after + extent <= high ? after : pointer - TIP_OFFSET - extent;
  return Math.max(low, Math.min(start, high - extent));
}

export function placeTip(pointer: TipPoint, size: TipSize, area: TipArea): TipPoint {
  return {
    x: along(pointer.x, size.width, area.left, area.right),
    y: along(pointer.y, size.height, area.top, area.bottom),
  };
}
