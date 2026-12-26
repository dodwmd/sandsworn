import { describe, expect, it } from "vitest";
import structures from "../../src/data/structures.json";
import units from "../../src/data/units.json";
import { MAX_BUILD_TIME, MAX_COST, MAX_HP, MAX_PRODUCTION_MODIFIER } from "../../src/data/limits";
import { StructureDefSchema, UnitDefSchema } from "../../src/data/schema";

const structure = structures[0];
const unit = units[0];

describe.each([
  ["structure", StructureDefSchema, structure],
  ["unit", UnitDefSchema, unit],
])("%s production limits", (_name, schema, base) => {
  it.each([
    ["cost", MAX_COST],
    ["buildTime", MAX_BUILD_TIME],
    ["hp", MAX_HP],
  ])("accepts %s at its ceiling and rejects one above", (field, max) => {
    expect(schema.safeParse({ ...base, [field]: max }).success).toBe(true);
    const result = schema.safeParse({ ...base, [field]: max + 1 });
    expect(result.success).toBe(false);
    expect(result.error?.issues[0].path).toEqual([field]);
  });
});

describe("production arithmetic headroom", () => {
  it("keeps the largest cost times the largest progress a safe integer", () => {
    const scaledCost = (MAX_COST * MAX_PRODUCTION_MODIFIER) / 1000;
    const total = MAX_BUILD_TIME * 1000;
    expect(Number.isSafeInteger(scaledCost * total)).toBe(true);
    expect(scaledCost).toBeLessThan(2 ** 31);
  });
});
