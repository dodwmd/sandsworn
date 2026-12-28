import { describe, expect, it } from "vitest";
import structures from "../../src/data/structures.json";
import units from "../../src/data/units.json";
import { MAX_DAMAGE_MULTIPLIER, MAX_WEAPON_DAMAGE } from "../../src/data/limits";
import { StructureDefSchema, UnitDefSchema } from "../../src/data/schema";

const unit = units[0];
const turret = structures.find((candidate) => "weapon" in candidate);

function withDamage<T extends { weapon?: object }>(base: T | undefined, damage: number): T {
  if (!base?.weapon) throw new Error("fixture has no weapon");
  return { ...base, weapon: { ...base.weapon, damage } };
}

describe("weapon damage ceiling", () => {
  it.each([
    ["unit", UnitDefSchema, unit],
    ["structure", StructureDefSchema, turret],
  ])("accepts a %s weapon at the ceiling and rejects one above", (_name, schema, base) => {
    expect(schema.safeParse(withDamage(base, MAX_WEAPON_DAMAGE)).success).toBe(true);
    const result = schema.safeParse(withDamage(base, MAX_WEAPON_DAMAGE + 1));
    expect(result.success).toBe(false);
    expect(result.error?.issues[0].path).toEqual(["weapon", "damage"]);
  });

  it("keeps the scaled damage of the strongest hit inside an Int32Array slot", () => {
    const strongest = (MAX_WEAPON_DAMAGE * MAX_DAMAGE_MULTIPLIER) / 1000;
    expect(strongest).toBeLessThan(2 ** 31);
  });
});
