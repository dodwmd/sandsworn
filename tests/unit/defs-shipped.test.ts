import { describe, expect, it } from "vitest";
import factions from "../../src/data/factions.json";
import levels from "../../src/data/levels/level-01.json";
import story from "../../src/data/story/level-01.json";
import structures from "../../src/data/structures.json";
import units from "../../src/data/units.json";
import { loadGameData } from "../../src/data/loader";
import { createDefLookup } from "../../src/sim/defs";
import { defIndexOf } from "./support/defIndex";

const data = loadGameData({ factions, structures, units, levels: [levels], story });
const lookup = createDefLookup(data);

describe("def index convention on the shipped data", () => {
  it("numbers structures in structures.json order from zero", () => {
    const refinery = defIndexOf(data, "refinery");
    expect(lookup.structureAt(0)?.id).toBe(structures[0].id);
    expect(lookup.structureAt(refinery)?.id).toBe("refinery");
  });

  it("numbers units in units.json order after every structure", () => {
    const harvester = defIndexOf(data, "harvester");
    expect(lookup.unitAt(structures.length)?.id).toBe(units[0].id);
    expect(lookup.unitAt(harvester)?.id).toBe("harvester");
  });

  it("resolves every index to exactly one kind of definition", () => {
    for (let index = 0; index < structures.length + units.length; index++) {
      const asStructure = lookup.structureAt(index);
      const asUnit = lookup.unitAt(index);
      expect(Number(asStructure !== undefined) + Number(asUnit !== undefined)).toBe(1);
    }
  });
});
