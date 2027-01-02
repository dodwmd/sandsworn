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

function componentFrom(start: GridCell, cells: readonly GridCell[]): GridCell[] {
  const found = [start];
  for (const at of found) {
    for (const other of cells) {
      const touches = Math.abs(other.row - at.row) <= 1 && Math.abs(other.col - at.col) <= 1;
      if (touches && !found.includes(other)) found.push(other);
    }
  }
  return found;
}

function largestComponent(cells: readonly GridCell[]): GridCell[] {
  const components = cells.map((start) => componentFrom(start, cells));
  return components.reduce((best, next) => (next.length > best.length ? next : best), []);
}

export function tileCentreCell(grid: TipGrid): GridCell | undefined {
  const block = largestComponent(enclosedSandCells(grid));
  if (block.length === 0) return undefined;
  const row = block.reduce((sum, at) => sum + at.row, 0) / block.length;
  const col = block.reduce((sum, at) => sum + at.col, 0) / block.length;
  const gap = (at: GridCell): number => Math.hypot(at.row - row, at.col - col);
  return [...block].sort((a, b) => gap(a) - gap(b))[0];
}
