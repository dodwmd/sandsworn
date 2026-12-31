import type { PlacementArea } from "../../../src/render/ghost";

function inBounds(area: PlacementArea, x: number, y: number): boolean {
  return x >= 0 && y >= 0 && x < area.width && y < area.height;
}

export function tileArea(
  width: number,
  height: number,
  isValid: (x: number, y: number) => boolean,
): PlacementArea {
  const area: PlacementArea = {
    width,
    height,
    judge(x, y, footprint) {
      const bad: number[] = [];
      for (let row = y; row < y + footprint.h; row++) {
        for (let column = x; column < x + footprint.w; column++) {
          if (inBounds(area, column, row) && !isValid(column, row)) bad.push(row * width + column);
        }
      }
      return { bad, reason: undefined };
    },
  };
  return area;
}
