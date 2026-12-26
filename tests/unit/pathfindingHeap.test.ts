import { describe, expect, it } from "vitest";
import { findPath } from "../../src/sim/pathfinding";
import type { PathOptions, Point } from "../../src/sim/pathfinding";
import { Grid } from "../../src/sim/terrain";
import { Rng } from "../../src/sim/rng";
import { findPathLinear } from "./support/linearPathfinding";

interface Case {
  name: string;
  size: number;
  from: Point;
  to: Point;
  options: PathOptions;
}

const randomWalls = (seed: number, size: number, density: number): PathOptions => {
  const rng = new Rng(seed);
  const walls = new Set<number>();
  for (let i = 0; i < size * size; i++) if (rng.next() < density) walls.add(i);
  return { blocked: (x, y) => walls.has(y * size + x) };
};

const corner = (size: number): Point => ({ x: size - 1, y: size - 1 });
const origin: Point = { x: 0, y: 0 };

const cases = (): Case[] => [
  { name: "open diagonal ties", size: 12, from: origin, to: corner(12), options: {} },
  {
    name: "open knight offset ties",
    size: 15,
    from: { x: 2, y: 1 },
    to: { x: 11, y: 9 },
    options: {},
  },
  { name: "open straight line", size: 20, from: { x: 0, y: 7 }, to: { x: 19, y: 7 }, options: {} },
  {
    name: "wall with gap",
    size: 14,
    from: origin,
    to: { x: 13, y: 0 },
    options: { blocked: (x, y) => x === 6 && y !== 9 },
  },
  {
    name: "sparse random walls",
    size: 30,
    from: origin,
    to: corner(30),
    options: randomWalls(3, 30, 0.2),
  },
  {
    name: "dense random walls",
    size: 30,
    from: origin,
    to: corner(30),
    options: randomWalls(5, 30, 0.38),
  },
  {
    name: "another random layout",
    size: 25,
    from: { x: 1, y: 2 },
    to: { x: 22, y: 20 },
    options: randomWalls(9, 25, 0.3),
  },
  {
    name: "unreachable",
    size: 10,
    from: origin,
    to: corner(10),
    options: { blocked: (x) => x === 5 },
  },
];

describe("findPath against the linear-scan reference", () => {
  it.each(cases())("returns identical steps: $name", ({ size, from, to, options }) => {
    const grid = new Grid(size, size);
    const expected = findPathLinear(grid, from, to, options);
    expect(findPath(grid, from, to, options)).toEqual(expected);
  });

  it("covers both long reachable and unreachable references", () => {
    const outcomes = cases().map(({ size, from, to, options }) =>
      findPathLinear(new Grid(size, size), from, to, options),
    );
    expect(outcomes.some((o) => o.reachable && o.steps.length > 10)).toBe(true);
    expect(outcomes.some((o) => !o.reachable)).toBe(true);
  });

  it("matches the reference over many seeded random grids", () => {
    const rng = new Rng(21);
    for (let trial = 0; trial < 40; trial++) {
      const size = rng.int(6, 24);
      const options = randomWalls(100 + trial, size, 0.15 + rng.next() * 0.25);
      const grid = new Grid(size, size);
      const from = { x: rng.int(0, size - 1), y: rng.int(0, size - 1) };
      const to = { x: rng.int(0, size - 1), y: rng.int(0, size - 1) };
      expect(findPath(grid, from, to, options)).toEqual(findPathLinear(grid, from, to, options));
    }
  });
});

describe("findPath performance", () => {
  it("is faster than the linear-scan version on a long path across a large grid", () => {
    const size = 160;
    const grid = new Grid(size, size);
    const options = randomWalls(4, size, 0.25);
    const to = corner(size);
    const time = (run: () => unknown): number => {
      const start = performance.now();
      run();
      return performance.now() - start;
    };
    const linear = time(() => findPathLinear(grid, origin, to, options));
    const heap = time(() => findPath(grid, origin, to, options));
    expect(heap).toBeLessThan(linear);
  });
});
