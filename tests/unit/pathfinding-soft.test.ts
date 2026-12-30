import { describe, expect, it } from "vitest";
import { findPath } from "../../src/sim/pathfinding";
import { Grid } from "../../src/sim/terrain";

const WIDTH = 20;
const TALL = 200;

function wallAcross(column: number, gapRow: number | undefined): (x: number, y: number) => boolean {
  return (x, y) => x === column && y !== gapRow;
}

describe("findPath with soft tiles", () => {
  it("takes a short detour instead of crossing a soft tile", () => {
    const grid = new Grid(10, 10);
    const soft = (x: number, y: number): boolean => x === 5 && y === 5;
    const route = findPath(grid, { x: 0, y: 5 }, { x: 9, y: 5 }, { soft });
    expect(route.reachable).toBe(true);
    expect(route.steps.some(({ x, y }) => x === 5 && y === 5)).toBe(false);
    expect(route.steps.at(-1)).toEqual({ x: 9, y: 5 });
  });

  it("crosses a soft tile when the only other way is longer than the penalty", () => {
    const grid = new Grid(WIDTH, TALL);
    const wall = wallAcross(5, 0);
    const soft = (x: number, y: number): boolean => x === 5 && y === 100;
    const blocked = (x: number, y: number): boolean => wall(x, y) && !soft(x, y);
    const route = findPath(grid, { x: 0, y: 100 }, { x: 10, y: 100 }, { blocked, soft });
    expect(route.steps.some(({ x, y }) => x === 5 && y === 100)).toBe(true);
    expect(route.steps.at(-1)).toEqual({ x: 10, y: 100 });
  });

  it("does not settle on or beyond a soft tile when the goal is out of reach", () => {
    const grid = new Grid(10, 3);
    const soft = (x: number): boolean => x === 4;
    const blocked = (x: number): boolean => x === 7;
    const route = findPath(grid, { x: 0, y: 1 }, { x: 9, y: 1 }, { blocked, soft, closest: true });
    expect(route.steps.at(-1)?.x).toBe(3);
  });

  it("does not cut a corner past a soft tile", () => {
    const grid = new Grid(3, 3);
    const soft = (x: number, y: number): boolean => x === 1 && y === 0;
    const blocked = (x: number, y: number): boolean => x === 0 && y === 1;
    const route = findPath(grid, { x: 0, y: 0 }, { x: 1, y: 1 }, { blocked, soft });
    expect(route.steps).toEqual([
      { x: 1, y: 0 },
      { x: 1, y: 1 },
    ]);
  });

  it("stays on the edge column and wraps to the next row without reading past the width", () => {
    const grid = new Grid(5, 2);
    const route = findPath(grid, { x: 4, y: 0 }, { x: 0, y: 1 });
    expect(route.reachable).toBe(true);
    expect(route.steps.at(-1)).toEqual({ x: 0, y: 1 });
  });

  describe.each([
    { wallColumn: 3, extraTiles: 31.66, crosses: false },
    { wallColumn: 2, extraTiles: 32.83, crosses: true },
  ])("a detour of $extraTiles extra tiles", ({ wallColumn, crosses }) => {
    it(`${crosses ? "crosses" : "avoids"} the soft tile`, () => {
      const row = 30;
      const gapRow = row - 17;
      const grid = new Grid(2 * wallColumn + 1, 60);
      const soft = (x: number, y: number): boolean => x === wallColumn && y === row;
      const blocked = (x: number, y: number): boolean =>
        x === wallColumn && y !== gapRow && !soft(x, y);
      const start = { x: 0, y: row };
      const goal = { x: 2 * wallColumn, y: row };
      const route = findPath(grid, start, goal, { blocked, soft });
      expect(route.steps.some(({ x, y }) => x === wallColumn && y === row)).toBe(crosses);
    });
  });
});
