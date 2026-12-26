import { describe, expect, it } from "vitest";
import { findPath } from "../../src/sim/pathfinding";

const open = (): boolean => true;
const size = (n: number): { width: number; height: number } => ({ width: n, height: n });

describe("findPath", () => {
  it("finds a straight path", () => {
    const { reachable, steps } = findPath(size(10), { x: 0, y: 0 }, { x: 3, y: 0 }, open);
    expect(reachable).toBe(true);
    expect(steps.at(-1)).toEqual({ x: 3, y: 0 });
  });

  it("routes around walls", () => {
    const wall = (x: number, y: number): boolean => !(x === 2 && y < 4);
    const { steps } = findPath(size(6), { x: 0, y: 0 }, { x: 4, y: 0 }, wall);
    expect(steps.some((s) => s.y >= 4)).toBe(true);
    expect(steps.every((s) => wall(s.x, s.y))).toBe(true);
  });

  it("reports unreachable targets", () => {
    const wall = (x: number): boolean => x !== 2;
    expect(findPath(size(5), { x: 0, y: 0 }, { x: 4, y: 0 }, wall).reachable).toBe(false);
  });

  it("does not cut diagonal corners", () => {
    const blocked = (x: number, y: number): boolean =>
      !((x === 1 && y === 0) || (x === 0 && y === 1));
    expect(findPath(size(3), { x: 0, y: 0 }, { x: 1, y: 1 }, blocked).reachable).toBe(false);
  });

  it("is deterministic", () => {
    const a = findPath(size(20), { x: 0, y: 0 }, { x: 19, y: 19 }, open);
    const b = findPath(size(20), { x: 0, y: 0 }, { x: 19, y: 19 }, open);
    expect(a).toEqual(b);
  });

  it("returns an empty path when already there", () => {
    expect(findPath(size(3), { x: 1, y: 1 }, { x: 1, y: 1 }, open)).toEqual({
      reachable: true,
      steps: [],
    });
  });
});
