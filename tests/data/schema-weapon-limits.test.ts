import { describe, expect, it } from "vitest";
import structures from "../../src/data/structures.json";
import units from "../../src/data/units.json";
import {
  MAX_FOOTPRINT_SIDE,
  MAX_MAP_SIDE,
  MAX_WEAPON_COOLDOWN,
  MAX_WEAPON_RANGE,
} from "../../src/data/limits";
import { LevelDefSchema, StructureDefSchema, UnitDefSchema } from "../../src/data/schema";
import { level } from "./loaderFixtures";
import { fromInt } from "../../src/sim/fixed";

const unit = units[0];
const turret = structures.find((candidate) => "weapon" in candidate);

function withWeapon<T extends { weapon?: object }>(base: T | undefined, patch: object): T {
  if (!base?.weapon) throw new Error("fixture has no weapon");
  return { ...base, weapon: { ...base.weapon, ...patch } };
}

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
