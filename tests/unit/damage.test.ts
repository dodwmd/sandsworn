import { describe, expect, it } from "vitest";
import multipliersJson from "../../src/data/damageMultipliers.json";
import { loadDamageMultipliers } from "../../src/data/damageMultipliers";
import { ArmourClassSchema, DamageTypeSchema } from "../../src/data/schema";
import type { UnitDef, WeaponDef } from "../../src/data/schema";
import { MAX_DAMAGE_MULTIPLIER, MAX_WEAPON_DAMAGE } from "../../src/data/limits";
import { damageMultiplier, scaledDamage } from "../../src/sim/damage";

const table = loadDamageMultipliers(multipliersJson);

type DamageType = WeaponDef["damageType"];
type Armour = UnitDef["armour"];

function asDamageType(value: string): DamageType {
  return value as DamageType;
}

function asArmour(value: string): Armour {
  return value as Armour;
}

describe("damageMultiplier", () => {
  it("returns the thousandths entry for every damage type and armour class", () => {
    for (const type of DamageTypeSchema.options) {
      for (const armour of ArmourClassSchema.options) {
        expect(damageMultiplier(table, type, armour)).toBe(table[type][armour]);
      }
    }
  });

  it("returns exactly the configured value, including 1000 and 0", () => {
    const custom = loadDamageMultipliers({
      "small-arms": { light: 1000, heavy: 0, fortified: 250 },
      "armour-piercing": { light: 500, heavy: 1250, fortified: 750 },
      explosive: { light: 800, heavy: 1000, fortified: 1500 },
    });
    expect(damageMultiplier(custom, "small-arms", "light")).toBe(1000);
    expect(damageMultiplier(custom, "small-arms", "heavy")).toBe(0);
    expect(damageMultiplier(custom, "explosive", "fortified")).toBe(1500);
  });

  it.each(["plasma", "toString", "__proto__", ""])(
    "throws RangeError for damage type '%s'",
    (type) => {
      expect(() => damageMultiplier(table, asDamageType(type), "light")).toThrow(RangeError);
    },
  );

  it.each(["adamant", "constructor", "__proto__", ""])(
    "throws RangeError for armour '%s'",
    (armour) => {
      expect(() => damageMultiplier(table, "small-arms", asArmour(armour))).toThrow(RangeError);
    },
  );

  it("names the unknown class in the error", () => {
    expect(() => damageMultiplier(table, asDamageType("plasma"), "light")).toThrow(/plasma/);
    expect(() => damageMultiplier(table, "small-arms", asArmour("adamant"))).toThrow(/adamant/);
  });
});

describe("scaledDamage", () => {
  it.each([
    [6, 1250, 7],
    [6, 1000, 6],
    [6, 500, 3],
    [45, 500, 22],
    [45, 1250, 56],
    [10, 333, 3],
    [150, 2000, 300],
    [1, 250, 1],
    [1, 1, 1],
    [6, 0, 0],
    [0, 1000, 0],
  ])("scales %i damage at %i per mille to %i, at least 1 for a positive hit", (d, m, want) => {
    expect(scaledDamage(d, m)).toBe(want);
  });

  it("keeps the strongest allowed hit exact and inside an Int32Array slot", () => {
    const hit = scaledDamage(MAX_WEAPON_DAMAGE, MAX_DAMAGE_MULTIPLIER);
    expect(hit).toBe((MAX_WEAPON_DAMAGE * MAX_DAMAGE_MULTIPLIER) / 1000);
    expect(Int32Array.of(hit)[0]).toBe(hit);
  });
});
