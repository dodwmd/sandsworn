import { describe, expect, it } from "vitest";
import multipliersJson from "../../src/data/damageMultipliers.json";
import { loadDamageMultipliers } from "../../src/data/damageMultipliers";
import { MAX_DAMAGE_MULTIPLIER } from "../../src/data/limits";
import { ArmourClassSchema, DamageTypeSchema } from "../../src/data/schema";

const damageTypes = DamageTypeSchema.options;
const armourClasses = ArmourClassSchema.options;

function tableWith(cell: unknown): Record<string, Record<string, unknown>> {
  const row = Object.fromEntries(armourClasses.map((armour) => [armour, 1000]));
  const table = Object.fromEntries(damageTypes.map((type) => [type, { ...row }]));
  return { ...table, [damageTypes[0]]: { ...row, [armourClasses[0]]: cell } };
}

describe("loadDamageMultipliers", () => {
  it("loads a multiplier for every damage type against every armour class", () => {
    const table = loadDamageMultipliers(multipliersJson);
    for (const type of damageTypes) {
      for (const armour of armourClasses) {
        expect(Number.isInteger(table[type][armour])).toBe(true);
        expect(table[type][armour]).toBeGreaterThanOrEqual(0);
      }
    }
  });

  it("gives each damage type a different armour class it is strongest against", () => {
    const table = loadDamageMultipliers(multipliersJson);
    const strongest = damageTypes.map((type) => {
      const row = armourClasses.map((armour) => table[type][armour]);
      return armourClasses[row.indexOf(Math.max(...row))];
    });
    expect(new Set(strongest).size).toBe(damageTypes.length);
  });

  it("accepts the largest and the zero multiplier", () => {
    expect(() => loadDamageMultipliers(tableWith(MAX_DAMAGE_MULTIPLIER))).not.toThrow();
    expect(() => loadDamageMultipliers(tableWith(0))).not.toThrow();
  });

  it("names the row and column of a bad cell", () => {
    const raw = { ...tableWith(1000), [damageTypes[0]]: {} };
    expect(() => loadDamageMultipliers(raw)).toThrow(
      new RegExp(`${damageTypes[0]}\\.${armourClasses[0]}`),
    );
  });

  it.each([
    ["a fractional multiplier", tableWith(1000.5)],
    ["a negative multiplier", tableWith(-1)],
    ["a multiplier above the limit", tableWith(MAX_DAMAGE_MULTIPLIER + 1)],
    ["an unknown damage type", { ...tableWith(1000), plasma: {} }],
    ["a missing damage type", Object.fromEntries(Object.entries(tableWith(1000)).slice(1))],
    ["a missing armour class", { ...tableWith(1000), [damageTypes[0]]: {} }],
    ["a non-object", 7],
  ])("rejects %s", (_name, raw) => {
    expect(() => loadDamageMultipliers(raw)).toThrow(/damage multipliers/);
  });
});
