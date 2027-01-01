import { describe, expect, it } from "vitest";
import { ONE, fromInt, fsqrt } from "../../src/sim/fixed";
import { UNREACHED, pathCosts } from "../../src/sim/pathCosts";
import { Grid } from "../../src/sim/terrain";

const DIAGONAL = fsqrt(fromInt(2));
const nothingBlocked = (): boolean => false;

function noGoals(grid: Grid): Uint8Array {
  return new Uint8Array(grid.width * grid.height);
}

function costAt(costs: Int32Array, grid: Grid, x: number, y: number): number {
  return costs[grid.idx(x, y)];
}

describe("pathCosts", () => {
  it("costs one per straight step and the diagonal cost per diagonal step", () => {
    const grid = new Grid(8, 8);
    const costs = pathCosts(grid, { x: 1, y: 1 }, nothingBlocked, noGoals(grid));
    expect(costAt(costs, grid, 1, 1)).toBe(0);
    expect(costAt(costs, grid, 4, 1)).toBe(3 * ONE);
    expect(costAt(costs, grid, 3, 3)).toBe(2 * DIAGONAL);
  });

  it("walks around a wall and leaves sealed tiles unreached", () => {
    const grid = new Grid(5, 5);
    const wall = (x: number, y: number): boolean => x === 2 && y < 4;
    const costs = pathCosts(grid, { x: 0, y: 0 }, wall, noGoals(grid));
    expect(costAt(costs, grid, 2, 1)).toBe(UNREACHED);
    expect(costAt(costs, grid, 3, 0)).toBeGreaterThan(6 * ONE);
    const sealed = pathCosts(grid, { x: 0, y: 0 }, (x) => x === 2, noGoals(grid));
    expect(costAt(sealed, grid, 4, 4)).toBe(UNREACHED);
  });

  it("does not cut a corner between two blocked tiles", () => {
    const grid = new Grid(4, 4);
    const corner = (x: number, y: number): boolean => (x === 1 && y === 0) || (x === 0 && y === 1);
    const costs = pathCosts(grid, { x: 0, y: 0 }, corner, noGoals(grid));
    expect(costAt(costs, grid, 1, 1)).toBe(UNREACHED);
  });

  it("reaches nothing from a start off the map", () => {
    const grid = new Grid(3, 3);
    const costs = pathCosts(grid, { x: -1, y: 0 }, nothingBlocked, noGoals(grid));
    expect(costs.every((cost) => cost === UNREACHED)).toBe(true);
  });

  it("stops spreading once the nearest goal is settled, keeping ties at that cost", () => {
    const grid = new Grid(9, 1);
    const goals = noGoals(grid);
    goals[2] = 1;
    goals[0] = 1;
    const costs = pathCosts(grid, { x: 1, y: 0 }, nothingBlocked, goals);
    expect(costAt(costs, grid, 0, 0)).toBe(ONE);
    expect(costAt(costs, grid, 2, 0)).toBe(ONE);
    expect(costAt(costs, grid, 8, 0)).toBe(UNREACHED);
  });

  it("does not cut a corner past a single blocked side", () => {
    const grid = new Grid(4, 4);
    const oneSide = (x: number, y: number): boolean => x === 1 && y === 0;
    const costs = pathCosts(grid, { x: 0, y: 0 }, oneSide, noGoals(grid));
    expect(costAt(costs, grid, 1, 1)).toBe(2 * ONE);
  });

  it("reaches nothing from a start off the map beside a real row", () => {
    const grid = new Grid(3, 3);
    const costs = pathCosts(grid, { x: -1, y: 1 }, nothingBlocked, noGoals(grid));
    expect(costs.every((cost) => cost === UNREACHED)).toBe(true);
  });
});
