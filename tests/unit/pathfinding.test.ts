import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { findPath } from "../../src/sim/pathfinding";
import { Grid } from "../../src/sim/terrain";

const grid = (n: number): Grid => new Grid(n, n);

describe("findPath", () => {
  it("finds a straight path", () => {
    const { reachable, steps } = findPath(grid(10), { x: 0, y: 0 }, { x: 3, y: 0 });
    expect(reachable).toBe(true);
    expect(steps).toEqual([
      { x: 1, y: 0 },
      { x: 2, y: 0 },
      { x: 3, y: 0 },
    ]);
  });

  it("routes around walls", () => {
    const wall = (x: number, y: number): boolean => x === 2 && y < 4;
    const { steps } = findPath(grid(6), { x: 0, y: 0 }, { x: 4, y: 0 }, { blocked: wall });
    expect(steps.some((s) => s.y >= 4)).toBe(true);
    expect(steps.every((s) => !wall(s.x, s.y))).toBe(true);
  });

  it("reports unreachable targets", () => {
    const wall = (x: number): boolean => x === 2;
    const result = findPath(grid(5), { x: 0, y: 0 }, { x: 4, y: 0 }, { blocked: wall });
    expect(result).toEqual({ reachable: false, steps: [] });
  });

  it("does not cut diagonal corners", () => {
    const blocked = (x: number, y: number): boolean => (x === 1 && y === 0) || (x === 0 && y === 1);
    const result = findPath(grid(3), { x: 0, y: 0 }, { x: 1, y: 1 }, { blocked });
    expect(result.reachable).toBe(false);
  });

  it("does not cut a corner blocked on one side", () => {
    const blocked = (x: number, y: number): boolean => x === 1 && y === 0;
    const { steps } = findPath(grid(3), { x: 0, y: 0 }, { x: 1, y: 1 }, { blocked });
    expect(steps).toEqual([
      { x: 0, y: 1 },
      { x: 1, y: 1 },
    ]);
  });

  it("takes diagonals when open", () => {
    const { steps } = findPath(grid(5), { x: 0, y: 0 }, { x: 3, y: 3 });
    expect(steps).toHaveLength(3);
  });

  it("prefers straight moves when a diagonal detour costs more than sqrt2", () => {
    const edge = (x: number, y: number): boolean => x === 1 && y === 0;
    const around = findPath(grid(5), { x: 0, y: 0 }, { x: 4, y: 1 }, { blocked: edge });
    expect(around.steps).toEqual([
      { x: 0, y: 1 },
      { x: 1, y: 1 },
      { x: 2, y: 1 },
      { x: 3, y: 1 },
      { x: 4, y: 1 },
    ]);
    const pillar = (x: number, y: number): boolean => x === 1 && y <= 1;
    const cheaper = findPath(grid(5), { x: 0, y: 0 }, { x: 4, y: 0 }, { blocked: pillar });
    expect(cheaper.steps).toEqual([
      { x: 0, y: 1 },
      { x: 0, y: 2 },
      { x: 1, y: 2 },
      { x: 2, y: 2 },
      { x: 3, y: 1 },
      { x: 4, y: 0 },
    ]);
  });

  it("is deterministic", () => {
    const a = findPath(grid(20), { x: 0, y: 0 }, { x: 19, y: 19 });
    const b = findPath(grid(20), { x: 0, y: 0 }, { x: 19, y: 19 });
    expect(a).toEqual(b);
  });

  it("breaks equal-cost ties by lowest cell index", () => {
    const { steps } = findPath(grid(5), { x: 0, y: 0 }, { x: 2, y: 1 });
    expect(steps).toEqual([
      { x: 1, y: 0 },
      { x: 2, y: 1 },
    ]);
  });

  it("prefers the lowest index even when a higher index tied first", () => {
    const { steps } = findPath(grid(5), { x: 0, y: 1 }, { x: 2, y: 0 });
    expect(steps).toEqual([
      { x: 1, y: 0 },
      { x: 2, y: 0 },
    ]);
  });

  it("returns an empty path when already there", () => {
    expect(findPath(grid(3), { x: 1, y: 1 }, { x: 1, y: 1 })).toEqual({
      reachable: true,
      steps: [],
    });
  });

  it("rejects out of bounds endpoints", () => {
    expect(findPath(grid(3), { x: 0, y: 0 }, { x: 5, y: 5 }).reachable).toBe(false);
    expect(findPath(grid(3), { x: -1, y: 0 }, { x: 1, y: 1 }).reachable).toBe(false);
    expect(findPath(grid(3), { x: 3, y: 0 }, { x: 0, y: 2 }).reachable).toBe(false);
    expect(findPath(grid(3), { x: 0, y: 2 }, { x: 3, y: 0 }).reachable).toBe(false);
  });

  it("rejects a blocked target", () => {
    const blocked = (x: number, y: number): boolean => x === 2 && y === 2;
    expect(findPath(grid(3), { x: 0, y: 0 }, { x: 2, y: 2 }, { blocked }).reachable).toBe(false);
  });

  it("restricts movement to safe ground on request", () => {
    const g = grid(5);
    for (let x = 0; x < 5; x++) g.setTerrain(x, 4, "rock");
    const along = findPath(g, { x: 0, y: 4 }, { x: 4, y: 4 }, { safeOnly: true });
    expect(along.reachable).toBe(true);
    expect(along.steps.every((s) => g.isSafe(s.x, s.y))).toBe(true);
    expect(findPath(g, { x: 0, y: 4 }, { x: 4, y: 0 }, { safeOnly: true }).reachable).toBe(false);
  });

  it("searches around sand when safeOnly and a rock route exists", () => {
    const g = grid(5);
    for (let x = 0; x < 5; x++) g.setTerrain(x, 4, "rock");
    for (let y = 2; y < 4; y++) {
      g.setTerrain(0, y, "rock");
      g.setTerrain(4, y, "rock");
    }
    const from = { x: 0, y: 2 };
    const to = { x: 4, y: 2 };
    expect(findPath(g, from, to).steps).toHaveLength(4);
    const { reachable, steps } = findPath(g, from, to, { safeOnly: true });
    expect(reachable).toBe(true);
    expect(steps.length).toBeGreaterThan(4);
    expect(steps.at(-1)).toEqual(to);
    expect(steps.every((s) => g.isSafe(s.x, s.y))).toBe(true);
  });

  it("uses no floating point math", () => {
    const source = readFileSync(new URL("../../src/sim/pathfinding.ts", import.meta.url), "utf8");
    expect(source).not.toMatch(/Math\.(sqrt|SQRT2)|Float64Array|Infinity/);
  });
});
