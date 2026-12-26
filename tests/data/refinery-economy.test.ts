import { describe, expect, it } from "vitest";
import { loadGameData } from "../../src/data/loader";
import { StructureDefSchema } from "../../src/data/schema";
import { buildEconomyDefs } from "../../src/sim/economyDefs";
import factions from "../../src/data/factions.json";
import levels from "../../src/data/levels/level-01.json";
import story from "../../src/data/story/level-01.json";
import structures from "../../src/data/structures.json";
import units from "../../src/data/units.json";

const data = loadGameData({ factions, structures, units, levels: [levels], story });
const refineryJson = structures.find((entry) => entry.function === "refinery");

describe("economy numbers in data", () => {
  it("gives every refinery an unload rate and a supplies conversion", () => {
    for (const refinery of data.structures.values()) {
      if (refinery.function === "refinery") {
        expect(refinery.refine?.unloadRate).toBeGreaterThan(0);
        expect(refinery.refine?.creditsPerUnit).toBeGreaterThan(0);
      }
    }
  });

  it("feeds the harvester capacity and rate into the economy defs", () => {
    const defs = buildEconomyDefs(data.units, data.structures);
    const harvesterIndex = [...data.units.keys()].indexOf("harvester");
    expect(defs.harvesters.get(harvesterIndex)).toEqual(data.units.get("harvester")?.harvest);
    expect(defs.refineries.size).toBe(1);
  });

  it.each([0, -1, 1.5])("rejects a refine value of %s", (bad) => {
    const result = StructureDefSchema.safeParse({
      ...refineryJson,
      refine: { unloadRate: bad, creditsPerUnit: 1 },
    });
    expect(result.success).toBe(false);
  });
});
