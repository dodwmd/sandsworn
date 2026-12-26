export interface GhostFootprint {
  readonly w: number;
  readonly h: number;
}

export interface PlacementArea {
  readonly width: number;
  readonly height: number;
  readonly isValid: (x: number, y: number) => boolean;
}

export interface GhostCell {
  readonly x: number;
  readonly y: number;
  readonly valid: boolean;
}

function cellValid(area: PlacementArea, x: number, y: number): boolean {
  const inBounds = x >= 0 && y >= 0 && x < area.width && y < area.height;
  return inBounds && area.isValid(x, y);
}

export function ghostCells(
  area: PlacementArea,
  footprint: GhostFootprint,
  x: number,
  y: number,
): GhostCell[] {
  if (![x, y, footprint.w, footprint.h].every(Number.isInteger)) return [];
  const cells: GhostCell[] = [];
  for (let row = y; row < y + footprint.h; row++) {
    for (let column = x; column < x + footprint.w; column++) {
      cells.push({ x: column, y: row, valid: cellValid(area, column, row) });
    }
  }
  return cells;
}

export function ghostIsValid(cells: readonly GhostCell[]): boolean {
  return cells.length > 0 && cells.every((cell) => cell.valid);
}
