import { defSpeedTable } from "../../src/sim/unitSpeeds";
import { describe, expect, it } from "vitest";
import { loadGameData } from "../../src/data/loader";
import { StructureDefSchema, UnitDefSchema } from "../../src/data/schema";
import { createDefLookup } from "../../src/sim/defs";
import { economyTables } from "../../src/sim/economyTables";
import factions from "../../src/data/factions.json";
import levels from "../../src/data/levels/level-01.json";
import story from "../../src/data/story/level-01.json";
import structures from "../../src/data/structures.json";
import units from "../../src/data/units.json";

const data = loadGameData({ factions, structures, units, levels: [levels], story });
function indexed<T>(entry: { index: number; def: T } | undefined): { index: number; def: T } {
  if (!entry) throw new Error("shipped def missing");
  return entry;
}

const refineryJson = structures.find((entry) => entry.function === "refinery");
const turretJson = structures.find((entry) => entry.function === "turret");

describe("economy numbers in data", () => {
  it("gives every refinery an unload rate and a supplies conversion", () => {
    for (const refinery of data.structures.values()) {
      if (refinery.function === "refinery") {
        expect(refinery.refine?.unloadRate).toBeGreaterThan(0);
        expect(refinery.refine?.creditsPerUnit).toBeGreaterThan(0);
      }
    }
  });

  it("feeds the shipped harvester and refinery numbers into the economy tables", () => {
    const defs = createDefLookup(data);
    const tables = economyTables(data, defs, defSpeedTable(data, defs));
    const harvester = indexed(defs.unit("harvester"));
    const refinery = indexed(defs.structure("refinery"));
    expect(tables.capacity[harvester.index]).toBe(harvester.def.harvest?.capacity);
    expect(tables.rate[harvester.index]).toBe(harvester.def.harvest?.rate);
    expect(tables.unloadRate[refinery.index]).toBe(refinery.def.refine?.unloadRate);
    expect(tables.creditsPerUnit[refinery.index]).toBe(refinery.def.refine?.creditsPerUnit);
  });

  it("marks exactly one harvester and one refinery in the shipped tables", () => {
    const tables = economyTables(
      data,
      createDefLookup(data),
      defSpeedTable(data, createDefLookup(data)),
    );
    expect(tables.unloadRate.filter((rate) => rate > 0)).toHaveLength(1);
    expect(tables.capacity.filter((capacity) => capacity > 0)).toHaveLength(1);
  });

  it.each([0, -1, 1.5])("rejects a refine value of %s", (bad) => {
    const result = StructureDefSchema.safeParse({
      ...refineryJson,
      refine: { unloadRate: bad, creditsPerUnit: 1 },
    });
    expect(result.success).toBe(false);
  });
});

describe("refine matches the refinery function", () => {
  it("requires refine on a refinery", () => {
    const result = StructureDefSchema.safeParse({ ...refineryJson, refine: undefined });
    expect(result.success).toBe(false);
    expect(result.error?.issues[0].path).toEqual(["refine"]);
  });

  it("forbids refine on any other structure", () => {
    const result = StructureDefSchema.safeParse({
      ...turretJson,
      refine: { unloadRate: 1, creditsPerUnit: 1 },
    });
    expect(result.success).toBe(false);
    expect(result.error?.issues[0].path).toEqual(["refine"]);
  });

  it("accepts the shipped data", () => {
    for (const entry of structures) expect(StructureDefSchema.safeParse(entry).success).toBe(true);
  });
});

const harvesterJson = units.find((entry) => "harvest" in entry);
const liftJson = units.find((entry) => "lift" in entry);

describe("nested economy objects reject unknown keys", () => {
  it.each([
    ["refine", { ...refineryJson, refine: { unloadRate: 1, creditsPerUnit: 1, extra: 1 } }],
    ["footprint", { ...turretJson, footprint: { w: 1, h: 1, extra: 1 } }],
  ])("a structure %s with an extra key", (_name, candidate) => {
    expect(StructureDefSchema.safeParse(candidate).success).toBe(false);
  });

  it.each([
    ["harvest", { ...harvesterJson, harvest: { capacity: 1, rate: 1, extra: 1 } }],
    ["lift", { ...liftJson, lift: { capacity: 1, extra: 1 } }],
  ])("a unit %s with an extra key", (_name, candidate) => {
    expect(UnitDefSchema.safeParse(candidate).success).toBe(false);
  });
});
