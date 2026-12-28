import { describe, expect, it } from "vitest";
import {
  MAX_CREDITS_PER_UNIT,
  MAX_HARVEST_CAPACITY,
  MAX_HARVEST_RATE,
  MAX_UNLOAD_RATE,
} from "../../src/data/limits";
import { StructureDefSchema, UnitDefSchema } from "../../src/data/schema";
import structures from "../../src/data/structures.json";
import units from "../../src/data/units.json";

const refinery = structures.find((entry) => entry.function === "refinery");
const harvester = units.find((entry) => "harvest" in entry);

const refineSchema = (patch: object): ReturnType<typeof StructureDefSchema.safeParse> =>
  StructureDefSchema.safeParse({
    ...refinery,
    refine: { unloadRate: 1, creditsPerUnit: 1, ...patch },
  });

const harvestSchema = (patch: object): ReturnType<typeof UnitDefSchema.safeParse> =>
  UnitDefSchema.safeParse({ ...harvester, harvest: { capacity: 1, rate: 1, ...patch } });

describe("economy ceilings", () => {
  it.each([
    ["unloadRate", MAX_UNLOAD_RATE],
    ["creditsPerUnit", MAX_CREDITS_PER_UNIT],
  ])("a refine %s is accepted at the ceiling and rejected above it", (field, ceiling) => {
    expect(refineSchema({ [field]: ceiling }).success).toBe(true);
    const result = refineSchema({ [field]: ceiling + 1 });
    expect(result.success).toBe(false);
    expect(result.error?.issues[0].path).toEqual(["refine", field]);
  });

  it.each([
    ["capacity", MAX_HARVEST_CAPACITY],
    ["rate", MAX_HARVEST_RATE],
  ])("a harvest %s is accepted at the ceiling and rejected above it", (field, ceiling) => {
    expect(harvestSchema({ [field]: ceiling }).success).toBe(true);
    const result = harvestSchema({ [field]: ceiling + 1 });
    expect(result.success).toBe(false);
    expect(result.error?.issues[0].path).toEqual(["harvest", field]);
  });

  it("are named constants that keep every product inside an Int32Array slot", () => {
    expect([MAX_UNLOAD_RATE, MAX_CREDITS_PER_UNIT, MAX_HARVEST_CAPACITY, MAX_HARVEST_RATE]).toEqual(
      [1_000_000, 10_000, 1_000_000, 1_000_000],
    );
  });
});
