import type { Cell } from "./picking";

export interface CellRange {
  x0: number;
  y0: number;
  x1: number;
  y1: number;
}

function clampIndex(value: number, count: number): number {
  return Math.min(count - 1, Math.max(0, value));
}

export function clampCell(cell: Cell, width: number, height: number): Cell {
  return { x: clampIndex(cell.x, width), y: clampIndex(cell.y, height) };
}

export function rangeBetween(a: Cell, b: Cell, width: number, height: number): CellRange {
  const from = clampCell(a, width, height);
  const to = clampCell(b, width, height);
  return {
    x0: Math.min(from.x, to.x),
    y0: Math.min(from.y, to.y),
    x1: Math.max(from.x, to.x),
    y1: Math.max(from.y, to.y),
  };
}

export function cellsInRange(range: CellRange): Cell[] {
  const cells: Cell[] = [];
  for (let y = range.y0; y <= range.y1; y++) {
    for (let x = range.x0; x <= range.x1; x++) cells.push({ x, y });
  }
  return cells;
}
