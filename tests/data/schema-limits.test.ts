import { describe, expect, it } from "vitest";
import structures from "../../src/data/structures.json";
import units from "../../src/data/units.json";
import {
  MAX_BUILD_TIME,
  MAX_COST,
  MAX_DAMAGE_MULTIPLIER,
  MAX_FOOTPRINT_SIDE,
  MAX_GLINT_FIELD_AMOUNT,
  MAX_HP,
  MAX_MAP_SIDE,
  MAX_PRODUCTION_MODIFIER,
  MAX_WEAPON_COOLDOWN,
  MAX_WEAPON_DAMAGE,
  MAX_WEAPON_RANGE,
} from "../../src/data/limits";
import { LevelDefSchema, StructureDefSchema, UnitDefSchema } from "../../src/data/schema";
import { fromInt } from "../../src/sim/fixed";
import { level } from "./loaderFixtures";

const structure = structures[0];
const unit = units[0];
const turret = structures.find((candidate) => "weapon" in candidate);

function withWeapon<T extends { weapon?: object }>(base: T | undefined, patch: object): T {
  if (!base?.weapon) throw new Error("fixture has no weapon");
  return { ...base, weapon: { ...base.weapon, ...patch } };
}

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

describe("structure footprint ceiling", () => {
  it.each(["w", "h"])("accepts %s at its ceiling and rejects one above", (side) => {
    const footprint = (size: number): object => ({ ...structure.footprint, [side]: size });
    expect(
      StructureDefSchema.safeParse({ ...structure, footprint: footprint(MAX_FOOTPRINT_SIDE) })
        .success,
    ).toBe(true);
    const result = StructureDefSchema.safeParse({
      ...structure,
      footprint: footprint(MAX_FOOTPRINT_SIDE + 1),
    });
    expect(result.success).toBe(false);
    expect(result.error?.issues[0].path).toEqual(["footprint", side]);
  });

  it("allows 32 tiles per side, a chosen design limit well inside the fixed-point range", () => {
    expect(MAX_FOOTPRINT_SIDE).toBe(32);
  });

  it("keeps the squared diagonal of the largest footprint inside the fixed-point range", () => {
    expect(2 * MAX_FOOTPRINT_SIDE ** 2).toBeLessThan(2 ** 15);
  });
});

describe("weapon damage ceiling", () => {
  it.each([
    ["unit", UnitDefSchema, unit],
    ["structure", StructureDefSchema, turret],
  ])("accepts a %s weapon at the ceiling and rejects one above", (_name, schema, base) => {
    expect(schema.safeParse(withWeapon(base, { damage: MAX_WEAPON_DAMAGE })).success).toBe(true);
    const result = schema.safeParse(withWeapon(base, { damage: MAX_WEAPON_DAMAGE + 1 }));
    expect(result.success).toBe(false);
    expect(result.error?.issues[0].path).toEqual(["weapon", "damage"]);
  });

  it("keeps the scaled damage of the strongest hit inside an Int32Array slot", () => {
    const strongest = (MAX_WEAPON_DAMAGE * MAX_DAMAGE_MULTIPLIER) / 1000;
    expect(strongest).toBeLessThan(2 ** 31);
  });
});

describe.each([
  ["range", MAX_WEAPON_RANGE],
  ["cooldown", MAX_WEAPON_COOLDOWN],
])("weapon %s ceiling", (field, ceiling) => {
  it.each([
    ["unit", UnitDefSchema, unit],
    ["structure", StructureDefSchema, turret],
  ])("accepts a %s weapon at the ceiling and rejects one above", (_name, schema, base) => {
    expect(schema.safeParse(withWeapon(base, { [field]: ceiling })).success).toBe(true);
    const result = schema.safeParse(withWeapon(base, { [field]: ceiling + 1 }));
    expect(result.success).toBe(false);
    expect(result.error?.issues[0].path).toEqual(["weapon", field]);
  });
});

describe("documented ceilings (data-model.md)", () => {
  it("are 100,000 for weapon range and cooldown and 1024 for a map side", () => {
    expect([MAX_WEAPON_RANGE, MAX_WEAPON_COOLDOWN, MAX_MAP_SIDE]).toEqual([100_000, 100_000, 1024]);
  });

  it("is 1,000,000 for weapon damage", () => {
    expect(MAX_WEAPON_DAMAGE).toBe(1_000_000);
  });
});

describe("fixed-point query bounds", () => {
  it("keeps a query box around any position below the signed 32-bit range", () => {
    const farthestCentre = fromInt(MAX_MAP_SIDE + MAX_FOOTPRINT_SIDE);
    const longestReach = fromInt(MAX_WEAPON_RANGE) / 1000;
    const largestSlack = fromInt(MAX_FOOTPRINT_SIDE) + 1;
    expect(farthestCentre + longestReach + largestSlack).toBeLessThan(2 ** 31);
  });

  it("keeps the cooldown inside an Int32Array slot", () => {
    expect(MAX_WEAPON_COOLDOWN).toBeLessThan(2 ** 31);
  });
});

describe.each(["width", "height"])("tiled map %s ceiling", (side) => {
  const parse = (size: number): boolean => {
    const dimensions = { width: 4, height: 4, [side]: size };
    const rows = Array.from({ length: dimensions.height }, () => ".".repeat(dimensions.width));
    return LevelDefSchema.safeParse({ ...level("l1", []), map: { ...dimensions, rows } }).success;
  };

  it("accepts the ceiling and rejects one above", () => {
    expect(parse(MAX_MAP_SIDE)).toBe(true);
    expect(parse(MAX_MAP_SIDE + 1)).toBe(false);
  });
});

describe.each(["width", "height"])("generated map %s ceiling", (side) => {
  const parse = (size: number): boolean =>
    LevelDefSchema.safeParse({
      ...level("l1", []),
      map: { width: 8, height: 8, generator: "dunes", seed: 1, [side]: size },
    }).success;

  it("accepts the ceiling and rejects one above", () => {
    expect(parse(MAX_MAP_SIDE)).toBe(true);
    expect(parse(MAX_MAP_SIDE + 1)).toBe(false);
  });
});
