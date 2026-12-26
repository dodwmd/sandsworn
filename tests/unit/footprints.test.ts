import { describe, expect, it } from "vitest";
import structures from "../../src/data/structures.json";
import units from "../../src/data/units.json";
import { EntityKind } from "../../src/sim/defs";
import { Occupancy } from "../../src/sim/avoidance";
import { assignDistinctGoals } from "../../src/sim/goals";
import { occupiedTiles } from "../../src/sim/occupancy";
import {
  structureFootprint,
  entityFootprint,
  footprintAt,
  footprintTable,
  tilesOfEntity,
} from "../../src/sim/footprints";
import { infantry, lookup, makeShippedSim, placeStructure, shipped } from "./support/yardFixture";

describe("footprintTable", () => {
  it("lists structures in data order and stores no entry for units", () => {
    const table = footprintTable(shipped, lookup);
    expect(table).toHaveLength(structures.length);
    structures.forEach((structure, index) => {
      expect(table[index]).toEqual(structure.footprint);
    });
    expect(units.length).toBeGreaterThan(0);
  });

  it("ships a 3x3, a 3x2 and a 2x2 structure", () => {
    const sizes = new Set(structures.map(({ footprint }) => `${footprint.w}x${footprint.h}`));
    expect(sizes).toContain("3x3");
    expect(sizes).toContain("3x2");
    expect(sizes).toContain("2x2");
  });

  it("agrees with the def lookup for every structure def", () => {
    const table = footprintTable(shipped, lookup);
    table.forEach((entry, index) => {
      expect(entry).toEqual(structureFootprint(lookup, index));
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

describe("structureFootprint", () => {
  it("fails loudly for an index no structure owns", () => {
    expect(() => structureFootprint(lookup, 9999)).toThrow("no structure def at index");
    expect(() => structureFootprint(lookup, structures.length)).toThrow(
      "no structure def at index",
    );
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
});

describe("a structure entity whose def index belongs to a unit", () => {
  function corrupted(): { sim: ReturnType<typeof makeShippedSim>; id: number } {
    const sim = makeShippedSim(8);
    const id = infantry(sim, 1, 1);
    sim.world.store.kind[id] = EntityKind.structure;
    return { sim, id };
  }

  it("is refused by the table lookup", () => {
    const { sim, id } = corrupted();
    const table = footprintTable(shipped, lookup);
    expect(() => footprintAt(table, sim.world.store.def[id])).toThrow(RangeError);
  });

  it("is refused by every consumer in the same way", () => {
    const { sim, id } = corrupted();
    const table = footprintTable(shipped, lookup);
    const consumers = [
      () => entityFootprint(lookup, sim.world.store, id),
      () => tilesOfEntity(sim.world, table, id),
      () => occupiedTiles(sim.world, lookup),
    ];
    for (const consumer of consumers) expect(consumer).toThrow(RangeError);
  });

  it("is refused when goals are assigned", () => {
    const { sim } = corrupted();
    const walker = infantry(sim, 3, 3);
    const table = footprintTable(shipped, lookup);
    expect(() => {
      assignDistinctGoals(sim.world, [walker], { x: 5, y: 5 }, table);
    }).toThrow(RangeError);
  });

  it("is refused when movement claims tiles", () => {
    const { sim } = corrupted();
    const table = footprintTable(shipped, lookup);
    expect(() => Occupancy.from(sim.world, table)).toThrow(RangeError);
  });

  it("is refused by the whole sim step", () => {
    const { sim } = corrupted();
    const walker = infantry(sim, 3, 3);
    sim.submit({ type: "move", unitIds: [walker], x: 5, y: 5 }, 0);
    expect(() => {
      sim.step();
    }).toThrow(RangeError);
  });
});

describe("footprintAt", () => {
  it("refuses a fractional, a negative and an out-of-range def", () => {
    const table = footprintTable(shipped, lookup);
    for (const def of [1.5, -1, table.length]) {
      expect(() => footprintAt(table, def)).toThrow("no footprint entry for def");
    }
  });
});

describe("tilesOfEntity", () => {
  it("gives a unit exactly its own tile", () => {
    const sim = makeShippedSim(8);
    const walker = infantry(sim, 3, 4);
    const table = footprintTable(shipped, lookup);
    expect(tilesOfEntity(sim.world, table, walker)).toEqual([{ x: 3, y: 4 }]);
  });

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
