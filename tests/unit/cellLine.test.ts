import { describe, expect, it } from "vitest";
import { cellsAlong } from "../../src/game/cellLine";

const pairs = (cells: readonly { x: number; y: number }[]): number[][] =>
  cells.map((cell) => [cell.x, cell.y]);

describe("cellsAlong", () => {
  it("is empty when the cursor stays in one cell", () => {
    expect(cellsAlong({ x: 3, y: 3 }, { x: 3, y: 3 })).toEqual([]);
  });

  it("walks a straight row, excluding the start and including the end", () => {
    expect(pairs(cellsAlong({ x: 1, y: 2 }, { x: 4, y: 2 }))).toEqual([
      [2, 2],
      [3, 2],
      [4, 2],
    ]);
  });

  it("walks backwards up a column", () => {
    expect(pairs(cellsAlong({ x: 2, y: 5 }, { x: 2, y: 3 }))).toEqual([
      [2, 4],
      [2, 3],
    ]);
  });

  it("never steps diagonally, so every cell touches the one before", () => {
    const cells = cellsAlong({ x: 0, y: 0 }, { x: 5, y: 3 });
    const path = [{ x: 0, y: 0 }, ...cells];
    for (let i = 1; i < path.length; i++) {
      const gap = Math.abs(path[i].x - path[i - 1].x) + Math.abs(path[i].y - path[i - 1].y);
      expect(gap).toBe(1);
    }
    expect(path.at(-1)).toEqual({ x: 5, y: 3 });
    expect(cells).toHaveLength(8);
  });
});
