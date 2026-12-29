export interface GhostFootprint {
  readonly w: number;
  readonly h: number;
}

export interface Judgement {
  readonly bad: readonly number[];
  readonly reason: string | undefined;
}

export interface PlacementArea {
  readonly width: number;
  readonly height: number;
  judge(x: number, y: number, footprint: GhostFootprint): Judgement;
}

export interface GhostCell {
  readonly x: number;
  readonly y: number;
  readonly valid: boolean;
}

export interface Ghost {
  readonly cells: readonly GhostCell[];
  readonly reason: string | undefined;
}

const NO_GHOST: Ghost = { cells: [], reason: undefined };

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

export function ghostOf(
  area: PlacementArea,
  footprint: GhostFootprint,
  x: number,
  y: number,
): Ghost {
  if (![x, y, footprint.w, footprint.h].every(Number.isInteger)) return NO_GHOST;
  const judgement = area.judge(x, y, footprint);
  const bad = new Set(judgement.bad);
  const cells: GhostCell[] = [];
  for (let row = y; row < y + footprint.h; row++) {
    for (let column = x; column < x + footprint.w; column++) {
      const valid = inBounds(area, column, row) && !bad.has(row * area.width + column);
      cells.push({ x: column, y: row, valid });
    }
  }
  return { cells, reason: cells.every((cell) => cell.valid) ? undefined : judgement.reason };
}

export function ghostIsValid(cells: readonly GhostCell[]): boolean {
  return cells.length > 0 && cells.every((cell) => cell.valid);
}
