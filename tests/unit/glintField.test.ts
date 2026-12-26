import { describe, expect, it } from "vitest";
import { connectedGlint } from "../../src/sim/glintField";
import { Grid } from "../../src/sim/terrain";

type Cells = readonly (readonly [number, number])[];

function gridWith(cells: Cells): Grid {
  const grid = new Grid(12, 12);
  for (const [x, y] of cells) grid.setGlint(x, y, 10);
  return grid;
}

function keys(grid: Grid, cells: Cells): number[] {
  return cells.map(([x, y]) => grid.idx(x, y)).sort((a, b) => a - b);
}

describe("connectedGlint", () => {
  it("collects the whole component including diagonal neighbours", () => {
    const cells = [
      [2, 2],
      [3, 2],
      [4, 3],
      [5, 4],
    ] as const;
    const grid = gridWith([...cells, [9, 9]]);
    const found = [...connectedGlint(grid, [grid.idx(2, 2)])].sort((a, b) => a - b);
    expect(found).toEqual(keys(grid, cells));
  });

  it("leaves other fields alone", () => {
    const grid = gridWith([
      [2, 2],
      [8, 8],
    ]);
    expect(connectedGlint(grid, [grid.idx(2, 2)]).has(grid.idx(8, 8))).toBe(false);
  });

  it("unites the components of several failed cells", () => {
    const grid = gridWith([
      [1, 1],
      [2, 1],
      [8, 8],
      [8, 9],
    ]);
    const found = connectedGlint(grid, [grid.idx(1, 1), grid.idx(8, 8)]);
    expect(found.size).toBe(4);
  });

  it("includes a depleted failed cell and the glint touching it", () => {
    const grid = gridWith([[5, 5]]);
    const found = connectedGlint(grid, [grid.idx(4, 4)]);
    expect(found.has(grid.idx(4, 4))).toBe(true);
    expect(found.has(grid.idx(5, 5))).toBe(true);
  });

  it("does not walk across the map edge", () => {
    const grid = gridWith([
      [0, 0],
      [11, 0],
      [0, 11],
    ]);
    expect(connectedGlint(grid, [grid.idx(0, 0)]).size).toBe(1);
  });

  it("does not treat a wrapped row as adjacent", () => {
    const grid = gridWith([
      [11, 3],
      [0, 4],
    ]);
    expect(connectedGlint(grid, [grid.idx(11, 3)]).size).toBe(1);
  });

  it("walks a grid wider than it is tall", () => {
    const grid = new Grid(20, 6);
    for (const [x, y] of [
      [15, 2],
      [16, 3],
      [3, 5],
    ])
      grid.setGlint(x, y, 10);
    const found = connectedGlint(grid, [grid.idx(15, 2)]);
    expect([...found].sort((a, b) => a - b)).toEqual([grid.idx(15, 2), grid.idx(16, 3)]);
  });

  it("walks a grid taller than it is wide", () => {
    const grid = new Grid(6, 20);
    for (const [x, y] of [
      [2, 15],
      [3, 16],
      [5, 3],
    ])
      grid.setGlint(x, y, 10);
    const found = connectedGlint(grid, [grid.idx(2, 15)]);
    expect([...found].sort((a, b) => a - b)).toEqual([grid.idx(2, 15), grid.idx(3, 16)]);
  });
});
