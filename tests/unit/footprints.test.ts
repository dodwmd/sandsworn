import { describe, expect, it } from "vitest";
import structures from "../../src/data/structures.json";
import units from "../../src/data/units.json";
import {
  defFootprint,
  entityFootprint,
  footprintAt,
  footprintTable,
  tilesOfEntity,
} from "../../src/sim/footprints";
import { infantry, lookup, makeShippedSim, placeStructure, shipped } from "./support/yardFixture";

describe("footprintTable", () => {
  it("lists structures in data order, then one tile for every unit", () => {
    const table = footprintTable(shipped, lookup);
    expect(table).toHaveLength(structures.length + units.length);
    structures.forEach((structure, index) => {
      expect(table[index]).toEqual(structure.footprint);
    });
    for (const entry of table.slice(structures.length)) expect(entry).toEqual({ w: 1, h: 1 });
  });

  it("ships a 3x3, a 3x2 and a 2x2 structure", () => {
    const sizes = new Set(structures.map(({ footprint }) => `${footprint.w}x${footprint.h}`));
    expect(sizes).toContain("3x3");
    expect(sizes).toContain("3x2");
    expect(sizes).toContain("2x2");
  });

  it("agrees with the def lookup for every def", () => {
    const table = footprintTable(shipped, lookup);
    table.forEach((entry, index) => {
      expect(entry).toEqual(defFootprint(lookup, index));
    });
  });
});

describe("footprintAt", () => {
  it("fails loudly for a def outside the table", () => {
    const table = footprintTable(shipped, lookup);
    expect(() => footprintAt(table, table.length)).toThrow("no footprint entry for def");
    expect(() => footprintAt(table, -1)).toThrow("no footprint entry for def");
  });

  it("returns the entry at the def index", () => {
    const table = footprintTable(shipped, lookup);
    expect(footprintAt(table, 0)).toEqual(structures[0].footprint);
  });
});

describe("defFootprint", () => {
  it("fails loudly for an index no def owns", () => {
    expect(() => defFootprint(lookup, 9999)).toThrow("no def at index");
  });
});

describe("entityFootprint", () => {
  it("gives a unit one tile and a structure the footprint of its def", () => {
    const sim = makeShippedSim(8);
    const walker = infantry(sim, 1, 1);
    const yard = placeStructure(sim, "yard", 2, 2);
    expect(entityFootprint(lookup, sim.world.store, walker)).toEqual({ w: 1, h: 1 });
    expect(entityFootprint(lookup, sim.world.store, yard)).toEqual({ w: 3, h: 3 });
  });

  it("fails loudly on a structure entity whose def is a unit", () => {
    const sim = makeShippedSim(8);
    const walker = infantry(sim, 1, 1);
    sim.world.store.kind[walker] = 2;
    expect(() => entityFootprint(lookup, sim.world.store, walker)).toThrow(
      "structure entity has no structure def",
    );
  });
});

describe("tilesOfEntity", () => {
  it("lists every in-bounds tile from the anchor, row by row", () => {
    const sim = makeShippedSim(8);
    const refinery = placeStructure(sim, "refinery", 6, 6);
    const table = footprintTable(shipped, lookup);
    expect(tilesOfEntity(sim.world, table, refinery)).toEqual([
      { x: 6, y: 6 },
      { x: 7, y: 6 },
      { x: 6, y: 7 },
      { x: 7, y: 7 },
    ]);
  });
});
