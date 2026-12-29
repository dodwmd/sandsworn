import type { Size } from "../shared/size";

export interface OutlinePoint {
  readonly x: number;
  readonly y: number;
}

const OUTLINE_VALUE = 255;
const OPAQUE = 255;
const CHANNELS = 3;

function plot(out: Uint8ClampedArray, width: number, x: number, y: number): void {
  const offset = (y * width + x) * 4;
  out.fill(OUTLINE_VALUE, offset, offset + CHANNELS);
  out[offset + CHANNELS] = OPAQUE;
}

function drawLine(
  out: Uint8ClampedArray,
  width: number,
  from: OutlinePoint,
  to: OutlinePoint,
): void {
  const steps = Math.max(Math.abs(to.x - from.x), Math.abs(to.y - from.y), 1);
  for (let step = 0; step <= steps; step++) {
    const along = step / steps;
    plot(
      out,
      width,
      Math.round(from.x + (to.x - from.x) * along),
      Math.round(from.y + (to.y - from.y) * along),
    );
  }
}

export function drawOutline(
  out: Uint8ClampedArray,
  size: Size,
  corners: readonly OutlinePoint[],
): void {
  corners.forEach((corner, index) => {
    drawLine(out, size.width, corner, corners[(index + 1) % corners.length]);
  });
}
