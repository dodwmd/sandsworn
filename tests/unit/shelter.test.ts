import { describe, expect, it } from "vitest";
import { createDefLookup, EntityKind } from "../../src/sim/defs";
import { fromInt } from "../../src/sim/fixed";
import { createShelter } from "../../src/sim/wyrm/shelter";
import { createWorld, spawnEntity, type Player } from "../../src/sim/world";
import { sizedStructure } from "./support/defBuilders";

const players: Player[] = [
  { id: 0, factionId: "a", supplies: 0, powerProduced: 0, powerUsed: 0, isAI: false },
];

const WIDTH = 12;
const HEIGHT = 10;
const SHELTER_RADIUS = 2;

const defs = createDefLookup({
  factions: new Map(),
  structures: new Map([
    ["one", sizedStructure("one", 1, 1, 2000)],
    ["two", sizedStructure("two", 2, 2, 2000)],
    ["three", sizedStructure("three", 3, 3, 2000)],
  ]),
  units: new Map(),
});

const SIZES = [1, 2, 3];
const STRUCTURE_IDS = ["one", "two", "three"];
const DIRECTIONS = [-1, 0, 1];

interface Cell {
  readonly x: number;
  readonly y: number;
}

function reachAlong(origin: number, size: number, direction: number, distance: number): number {
  if (direction < 0) return origin - distance;
  return direction > 0 ? origin + size - 1 + distance : origin;
}

function reach(size: number, origin: Cell, direction: Cell, distance: number): Cell {
  return {
    x: reachAlong(origin.x, size, direction.x, distance),
    y: reachAlong(origin.y, size, direction.y, distance),
  };
}

function nearCells(size: number, x: number, y: number): boolean[] {
  const world = createWorld({ width: WIDTH, height: HEIGHT, seed: 1, players });
  spawnEntity(world, {
    def: defs.structure(STRUCTURE_IDS[size - 1])?.index ?? -1,
    kind: EntityKind.structure,
    owner: 0,
    x: fromInt(x),
    y: fromInt(y),
    hp: 100,
  });
  const shelter = createShelter(world, defs);
  const cells: boolean[] = [];
  for (let cy = 0; cy < HEIGHT; cy++) {
    for (let cx = 0; cx < WIDTH; cx++) cells.push(shelter.isNearStructure(cx, cy));
  }
  return cells;
}

function expectedCells(size: number, x: number, y: number): boolean[] {
  const cells: boolean[] = [];
  for (let cy = 0; cy < HEIGHT; cy++) {
    for (let cx = 0; cx < WIDTH; cx++) {
      const gapX = Math.max(x - cx, 0, cx - (x + size - 1));
      const gapY = Math.max(y - cy, 0, cy - (y + size - 1));
      cells.push(Math.max(gapX, gapY) <= SHELTER_RADIUS);
    }
  }
  return cells;
}

function at(cells: boolean[], x: number, y: number): boolean {
  return cells[y * WIDTH + x];
}

describe("shelter radius", () => {
  it.each(SIZES)(
    "shelters exactly two cells around a footprint of size %i, anywhere on the map",
    (size) => {
      for (let y = 0; y + size <= HEIGHT; y++) {
        for (let x = 0; x + size <= WIDTH; x++) {
          expect(
            nearCells(size, x, y),
            `size ${String(size)} at ${String(x)},${String(y)}`,
          ).toEqual(expectedCells(size, x, y));
        }
      }
    },
  );

  it.each(SIZES)(
    "shelters distance 2 and exposes distance 3 in all 8 directions, size %i",
    (size) => {
      const origin = { x: 5, y: 4 };
      const cells = nearCells(size, origin.x, origin.y);
      for (const dx of DIRECTIONS) {
        for (const dy of DIRECTIONS) {
          if (dx === 0 && dy === 0) continue;
          const label = `${String(dx)},${String(dy)}`;
          const near = reach(size, origin, { x: dx, y: dy }, SHELTER_RADIUS);
          const far = reach(size, origin, { x: dx, y: dy }, SHELTER_RADIUS + 1);
          expect(at(cells, near.x, near.y), `distance 2 toward ${label}`).toBe(true);
          expect(at(cells, far.x, far.y), `distance 3 toward ${label}`).toBe(false);
        }
      }
    },
  );
});

describe("shelter at the map edges", () => {
  it("does not wrap a top-left structure onto the last rows", () => {
    const cells = nearCells(1, 0, 0);
    for (const y of [HEIGHT - 2, HEIGHT - 1]) {
      for (const x of [0, 1, WIDTH - 2, WIDTH - 1]) expect(at(cells, x, y)).toBe(false);
    }
  });

  it("does not spill a right-edge structure into the next row", () => {
    const cells = nearCells(1, WIDTH - 1, 3);
    for (const x of [0, 1]) expect(at(cells, x, 4)).toBe(false);
    for (const x of [0, 1]) expect(at(cells, x, 5)).toBe(false);
  });

  it("does not spill a left-edge structure into the previous row", () => {
    const cells = nearCells(1, 0, 3);
    for (const x of [WIDTH - 2, WIDTH - 1]) expect(at(cells, x, 2)).toBe(false);
    for (const x of [WIDTH - 2, WIDTH - 1]) expect(at(cells, x, 1)).toBe(false);
  });

  it("does not spill a multi-cell right-edge structure into the next row", () => {
    const cells = nearCells(3, WIDTH - 3, 3);
    for (const x of [0, 1]) expect(at(cells, x, 7)).toBe(false);
    expect(at(cells, 0, 6)).toBe(false);
  });
});
