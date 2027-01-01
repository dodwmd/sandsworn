import { fromInt, fsqrt } from "./fixed";

export const DIAGONAL_COST = fsqrt(fromInt(2));

export const DIRECTIONS: readonly (readonly [number, number])[] = [
  [0, -1],
  [1, 0],
  [0, 1],
  [-1, 0],
  [1, -1],
  [1, 1],
  [-1, 1],
  [-1, -1],
];

export function isDiagonal(dx: number, dy: number): boolean {
  return dx !== 0 && dy !== 0;
}

export function cornerIsClear(sideAFirm: boolean, sideBFirm: boolean): boolean {
  return sideAFirm && sideBFirm;
}
