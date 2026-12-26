import { describe, expect, it } from "vitest";
import { findPath } from "../../src/sim/pathfinding";
import { Grid } from "../../src/sim/terrain";

const wallAtColumnTwo = (x: number): boolean => x === 2;

describe("findPath closest mode", () => {
  it("stops at the reachable tile nearest a walled-off goal", () => {
    const result = findPath(
      new Grid(5, 3),
      { x: 0, y: 1 },
      { x: 4, y: 1 },
      { blocked: wallAtColumnTwo, closest: true },
    );
    expect(result.reachable).toBe(true);
    expect(result.steps.at(-1)).toEqual({ x: 1, y: 1 });
  });

  it("settles beside a blocked goal tile", () => {
    const blockedGoal = (x: number, y: number): boolean => x === 3 && y === 0;
    const result = findPath(
      new Grid(5, 1),
      { x: 0, y: 0 },
      { x: 3, y: 0 },
      { blocked: blockedGoal, closest: true },
    );
    expect(result.steps.at(-1)).toEqual({ x: 2, y: 0 });
  });

  it("reports unreachable when the start is already the closest tile", () => {
    const boxedIn = (x: number, y: number): boolean => x !== 0 || y !== 0;
    const result = findPath(
      new Grid(4, 4),
      { x: 0, y: 0 },
      { x: 3, y: 3 },
      { blocked: boxedIn, closest: true },
    );
    expect(result).toEqual({ reachable: false, steps: [] });
  });

  it("still returns the exact path when the goal is reachable", () => {
    const result = findPath(new Grid(6, 1), { x: 0, y: 0 }, { x: 5, y: 0 }, { closest: true });
    expect(result.steps.at(-1)).toEqual({ x: 5, y: 0 });
    expect(result.steps).toHaveLength(5);
  });

  it("prefers the earliest tile when two are equally close", () => {
    const wall = (x: number): boolean => x === 2;
    const first = findPath(
      new Grid(5, 5),
      { x: 0, y: 0 },
      { x: 4, y: 4 },
      { blocked: wall, closest: true },
    );
    const second = findPath(
      new Grid(5, 5),
      { x: 0, y: 0 },
      { x: 4, y: 4 },
      { blocked: wall, closest: true },
    );
    expect(first).toEqual(second);
    expect(first.steps.at(-1)).toEqual({ x: 1, y: 4 });
  });

  it("keeps rejecting unreachable goals without the option", () => {
    const result = findPath(
      new Grid(5, 3),
      { x: 0, y: 1 },
      { x: 4, y: 1 },
      { blocked: wallAtColumnTwo },
    );
    expect(result.reachable).toBe(false);
  });

  it("settles on the first of several equally close tiles", () => {
    const blockedGoal = (x: number, y: number): boolean => x === 2 && y === 1;
    const result = findPath(
      new Grid(5, 3),
      { x: 0, y: 1 },
      { x: 2, y: 1 },
      { blocked: blockedGoal, closest: true },
    );
    expect(result.steps).toEqual([{ x: 1, y: 1 }]);
  });
});
