import { describe, expect, it, vi } from "vitest";
import { NodeHeap } from "../../src/sim/nodeHeap";
import { findPath } from "../../src/sim/pathfinding";
import type { PathOptions, Point } from "../../src/sim/pathfinding";
import { Grid } from "../../src/sim/terrain";
import { Rng } from "../../src/sim/rng";
import { findPathLinear, linearStats } from "./support/linearPathfinding";

interface Case {
  name: string;
  size: number;
  from: Point;
  to: Point;
  options: PathOptions;
}

const randomWalls = (seed: number, size: number, density: number, free: Point[]): PathOptions => {
  const rng = new Rng(seed);
  const walls = new Set<number>();
  for (let i = 0; i < size * size; i++) if (rng.next() < density) walls.add(i);
  for (const p of free) walls.delete(p.y * size + p.x);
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
    options: randomWalls(3, 30, 0.2, [origin, corner(30)]),
  },
  {
    name: "dense random walls",
    size: 30,
    from: origin,
    to: corner(30),
    options: randomWalls(5, 30, 0.38, [origin, corner(30)]),
  },
  {
    name: "another random layout",
    size: 25,
    from: { x: 1, y: 2 },
    to: { x: 22, y: 20 },
    options: randomWalls(9, 25, 0.3, [
      { x: 1, y: 2 },
      { x: 22, y: 20 },
    ]),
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

  it("matches the reference over many seeded random grids and searches every one", () => {
    const rng = new Rng(21);
    let reachable = 0;
    let unreachable = 0;
    for (let trial = 0; trial < 40; trial++) {
      const size = rng.int(6, 24);
      const from = { x: rng.int(0, size - 1), y: rng.int(0, size - 1) };
      const to = { x: rng.int(0, size - 1), y: rng.int(0, size - 1) };
      const options = randomWalls(100 + trial, size, 0.15 + rng.next() * 0.25, [from, to]);
      const grid = new Grid(size, size);
      const expected = findPathLinear(grid, from, to, options);
      expect(findPath(grid, from, to, options)).toEqual(expected);
      if (expected.reachable) reachable++;
      else unreachable++;
    }
    expect(reachable).toBeGreaterThanOrEqual(20);
    expect(unreachable).toBeGreaterThanOrEqual(3);
  });
});

interface HeapInternals {
  isBefore: (a: number, b: number) => boolean;
}

describe("findPath open-list work", () => {
  it("makes far fewer comparisons than the linear scan on a long reachable path", () => {
    const size = 160;
    const grid = new Grid(size, size);
    const to = corner(size);
    const options = randomWalls(4, size, 0.25, [origin, to]);

    linearStats.comparisons = 0;
    const expected = findPathLinear(grid, origin, to, options);
    const linearComparisons = linearStats.comparisons;

    const spy = vi.spyOn(NodeHeap.prototype as unknown as HeapInternals, "isBefore");
    const actual = findPath(grid, origin, to, options);
    const heapComparisons = spy.mock.calls.length;
    spy.mockRestore();

    expect(actual).toEqual(expected);
    expect(actual.reachable).toBe(true);
    expect(actual.steps.length).toBeGreaterThan(150);
    expect(heapComparisons).toBeGreaterThan(0);
    expect(heapComparisons * 10).toBeLessThan(linearComparisons);
  });
});
