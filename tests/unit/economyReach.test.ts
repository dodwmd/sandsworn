import { describe, expect, it } from "vitest";
import { approaches, isWalledOff } from "../../src/sim/economyReach";
import { footprintTable } from "../../src/sim/footprints";
import { createDefLookup } from "../../src/sim/defs";
import { TABLES, TURRET_DEF, makeEconomySim, spawnAt } from "./helpers/economyFixture";
import type { Sim } from "../../src/sim/tick";

type Tile = readonly [number, number];

const WALL: Tile[] = [
  [5, 4],
  [7, 4],
  [4, 6],
  [7, 6],
  [5, 7],
];

function walledSim(): Sim {
  const sim = makeEconomySim({ movement: false });
  for (const tile of WALL) spawnAt(sim, TURRET_DEF, 0, tile);
  return sim;
}

function walled(sim: Sim, from: Tile, cell: Tile): boolean {
  const footprints = footprintTable(TABLES, createDefLookup(TABLES));
  return isWalledOff(
    { world: sim.world, footprints },
    { x: from[0], y: from[1] },
    { x: cell[0], y: cell[1] },
  );
}

describe("isWalledOff", () => {
  it("is false in the open", () => {
    expect(walled(makeEconomySim({ movement: false }), [2, 6], [6, 6])).toBe(false);
  });

  it("is true for a cell enclosed by structures", () => {
    expect(walled(walledSim(), [2, 6], [6, 6])).toBe(true);
  });

  it("is false for a cell outside the enclosure", () => {
    expect(walled(walledSim(), [2, 6], [14, 6])).toBe(false);
  });

  it("is false when the harvester stands inside the enclosure with the cell", () => {
    expect(walled(walledSim(), [6, 6], [6, 6])).toBe(false);
  });

  it("is false when a neighbour of a blocked cell can be reached", () => {
    const sim = makeEconomySim({ movement: false });
    spawnAt(sim, TURRET_DEF, 0, [10, 10]);
    expect(walled(sim, [2, 2], [10, 10])).toBe(false);
  });

  it("is true when the cell sits in a corner pocket sealed by structures", () => {
    const sim = makeEconomySim({ movement: false, size: 12 });
    for (const tile of [
      [0, 2],
      [2, 0],
      [2, 2],
    ] as const)
      spawnAt(sim, TURRET_DEF, 0, tile);
    expect(walled(sim, [8, 8], [0, 0])).toBe(true);
  });
});

describe("isWalledOff from every side", () => {
  const sides: readonly (readonly [string, Tile])[] = [
    ["west", [2, 6]],
    ["east", [10, 6]],
    ["north", [6, 2]],
    ["south", [6, 10]],
  ];

  it.each(sides)("is false in the open from the %s", (_side, from) => {
    expect(walled(makeEconomySim({ movement: false }), from, [6, 6])).toBe(false);
  });
});

describe("isWalledOff corner cases", () => {
  it("is true for a harvester standing off the map", () => {
    expect(walled(makeEconomySim({ movement: false }), [-1, 5], [6, 6])).toBe(true);
  });

  it("does not squeeze through a diagonal gap between structures", () => {
    const sim = makeEconomySim({ movement: false });
    for (const tile of [
      [8, 6],
      [9, 8],
      [6, 8],
      [7, 9],
      [9, 10],
    ] as const)
      spawnAt(sim, TURRET_DEF, 0, tile);
    expect(walled(sim, [2, 2], [9, 9])).toBe(true);
  });
});

describe("approaches", () => {
  it("lists the cell and its eight neighbours", () => {
    const tiles = approaches({ x: 5, y: 7 }).map(({ x, y }) => `${x},${y}`);
    const expected = ["4,6", "5,6", "6,6", "4,7", "5,7", "6,7", "4,8", "5,8", "6,8"];
    expect([...tiles].sort((a, b) => a.localeCompare(b))).toEqual(
      [...expected].sort((a, b) => a.localeCompare(b)),
    );
  });
});
