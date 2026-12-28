import { describe, expect, it } from "vitest";
import factions from "../../src/data/factions.json";
import levels from "../../src/data/levels/level-01.json";
import story from "../../src/data/story/level-01.json";
import structures from "../../src/data/structures.json";
import units from "../../src/data/units.json";
import { loadGameData } from "../../src/data/loader";
import { createDefLookup } from "../../src/sim/defs";

const lookup = createDefLookup(
  loadGameData({ factions, structures, units, levels: [levels], story }),
);

describe("def index convention on the shipped data", () => {
  it("numbers structures in structures.json order from zero", () => {
    const indexes = structures.map((def) => lookup.structure(def.id)?.index);
    expect(indexes).toEqual(structures.map((_, position) => position));
    expect(structures.map((_, position) => lookup.structureAt(position)?.id)).toEqual(
      structures.map((def) => def.id),
    );
  });

  it("numbers units in units.json order after every structure", () => {
    const indexes = units.map((def) => lookup.unit(def.id)?.index);
    expect(indexes).toEqual(units.map((_, position) => structures.length + position));
    expect(units.map((_, position) => lookup.unitAt(structures.length + position)?.id)).toEqual(
      units.map((def) => def.id),
    );
  });

  it("resolves every index to exactly one kind of definition", () => {
    for (let index = 0; index < structures.length + units.length; index++) {
      const asStructure = lookup.structureAt(index);
      const asUnit = lookup.unitAt(index);
      expect(Number(asStructure !== undefined) + Number(asUnit !== undefined)).toBe(1);
    }
  });
});
