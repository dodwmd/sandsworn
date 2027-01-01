export type TipGrid = readonly (readonly (string | null)[])[];

export interface GridCell {
  readonly row: number;
  readonly col: number;
}

const isGlintTip = (tip: string | null): boolean => tip?.startsWith("Glint") === true;

const lineOf = (grid: TipGrid, at: GridCell, stepRow: number, stepCol: number): boolean => {
  for (let row = at.row + stepRow, col = at.col + stepCol; ; row += stepRow, col += stepCol) {
    if (row < 0 || col < 0 || row >= grid.length || col >= grid[row].length) return false;
    if (isGlintTip(grid[row][col])) return true;
  }
};

export function enclosedSandCells(grid: TipGrid): GridCell[] {
  const sand = grid.flatMap((cells, row) =>
    cells.flatMap((tip, col) => (tip === "Sand" ? [{ row, col }] : [])),
  );
  return sand.filter(
    (at) =>
      lineOf(grid, at, 0, -1) &&
      lineOf(grid, at, 0, 1) &&
      lineOf(grid, at, -1, 0) &&
      lineOf(grid, at, 1, 0),
  );
}
