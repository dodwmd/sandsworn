import { describe, expect, it } from "vitest";
import structures from "../../src/data/structures.json";
import units from "../../src/data/units.json";
import {
  MAX_BUILD_TIME,
  MAX_COST,
  MAX_GLINT_FIELD_AMOUNT,
  MAX_HP,
  MAX_PRODUCTION_MODIFIER,
} from "../../src/data/limits";
import { LevelDefSchema, StructureDefSchema, UnitDefSchema } from "../../src/data/schema";
import { level } from "./loaderFixtures";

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

describe("glint field amount limit", () => {
  const field = { x: 3, y: 2, radius: 1 };
  const parse = (amount: number): ReturnType<typeof LevelDefSchema.safeParse> =>
    LevelDefSchema.safeParse({ ...level("l1", []), glintFields: [{ ...field, amount }] });

  it("accepts an amount at its ceiling and rejects one above", () => {
    expect(parse(MAX_GLINT_FIELD_AMOUNT).success).toBe(true);
    const result = parse(MAX_GLINT_FIELD_AMOUNT + 1);
    expect(result.success).toBe(false);
    expect(result.error?.issues[0].path).toEqual(["glintFields", 0, "amount"]);
  });

  it("keeps the ceiling inside an Int32Array slot", () => {
    expect(MAX_GLINT_FIELD_AMOUNT).toBeLessThan(2 ** 31);
  });
});
