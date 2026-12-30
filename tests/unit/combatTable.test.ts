import { describe, expect, it } from "vitest";
import { combatTable, hitDamage } from "../../src/sim/combatTable";
import { damageMultiplier, scaledDamage } from "../../src/sim/damage";
import { ONE } from "../../src/sim/fixed";
import { data, defs, multipliers, withWeapon } from "./support/combatFixture";

const table = combatTable(data, multipliers);

function unitIndex(id: string): number {
  const entry = defs.unit(id);
  if (!entry) throw new Error(`no unit ${id}`);
  return entry.index;
}

function structureIndex(id: string): number {
  const entry = defs.structure(id);
  if (!entry) throw new Error(`no structure ${id}`);
  return entry.index;
}

describe("combatTable", () => {
  it("scales a unit weapon by the target armour for every shipped target", () => {
    const tank = data.units.get("medium-tank");
    if (!tank?.weapon) throw new Error("medium-tank is unarmed");
    const { damage, damageType } = tank.weapon;
    for (const [id, unit] of data.units) {
      if (unit.class === "air") continue;
      const expected = scaledDamage(damage, damageMultiplier(multipliers, damageType, unit.armour));
      expect(hitDamage(table, unitIndex("medium-tank"), unitIndex(id)), id).toBe(expected);
    }
    for (const [id, structure] of data.structures) {
      const expected = scaledDamage(
        damage,
        damageMultiplier(multipliers, damageType, structure.armour),
      );
      expect(hitDamage(table, unitIndex("medium-tank"), structureIndex(id)), id).toBe(expected);
    }
  });

  it("cannot hit what the weapon does not list", () => {
    const emplacement = structureIndex("emplacement");
    expect(hitDamage(table, emplacement, structureIndex("yard"))).toBe(0);
    expect(hitDamage(table, emplacement, unitIndex("infantry"))).toBeGreaterThan(0);
    expect(hitDamage(table, emplacement, unitIndex("lifter"))).toBeGreaterThan(0);
    expect(hitDamage(table, unitIndex("infantry"), unitIndex("lifter"))).toBe(0);
    expect(hitDamage(table, unitIndex("infantry"), structureIndex("yard"))).toBeGreaterThan(0);
  });

  it("hits a sandwyrm as ground and is unarmed for an unarmed def", () => {
    const wyrm = unitIndex("sandwyrm");
    for (const id of ["infantry", "medium-tank", "artillery"]) {
      expect(hitDamage(table, unitIndex(id), wyrm), id).toBeGreaterThan(0);
    }
    expect(hitDamage(table, unitIndex("lifter"), wyrm)).toBe(0);
    expect(hitDamage(table, unitIndex("harvester"), unitIndex("infantry"))).toBe(0);
    expect(hitDamage(table, wyrm, unitIndex("infantry"))).toBe(0);
  });

  it("cannot hit an armour class the multiplier table makes immune", () => {
    const immune = { ...multipliers, "small-arms": { light: 0, heavy: 500, fortified: 250 } };
    const custom = combatTable(data, immune);
    expect(hitDamage(custom, unitIndex("infantry"), unitIndex("infantry"))).toBe(0);
    expect(hitDamage(custom, unitIndex("infantry"), unitIndex("harvester"))).toBe(3);
  });

  it("converts weapon range and cooldown from data", () => {
    const infantry = unitIndex("infantry");
    const longer = combatTable(withWeapon("infantry", { range: 4500 }), multipliers);
    expect(table.range[infantry]).toBe(4 * ONE);
    expect(longer.range[infantry]).toBe(4 * ONE + ONE / 2);
    const fractional = combatTable(withWeapon("infantry", { range: 4501 }), multipliers);
    expect(fractional.range[infantry]).toBe(294977);
    expect(table.cooldown[infantry]).toBe(12);
    expect(table.cooldown[unitIndex("harvester")]).toBe(0);
  });

  it("takes footprints from structure defs and 1x1 for units", () => {
    const sizeOf = (index: number): number[] => [table.width[index], table.height[index]];
    expect(sizeOf(structureIndex("yard"))).toEqual([3, 3]);
    expect(sizeOf(structureIndex("refinery"))).toEqual([3, 2]);
    expect(sizeOf(unitIndex("infantry"))).toEqual([1, 1]);
  });

  it("pads the target search by the largest footprint half-diagonal, rounded up", () => {
    const exact = (Math.sqrt(3 * 3 + 3 * 3) / 2) * ONE;
    expect(table.slack).toBeGreaterThanOrEqual(exact);
    expect(table.slack).toBeLessThanOrEqual(Math.ceil(exact) + 1);
  });

  it("pads a roster of one-tile defs by the half-diagonal of one tile", () => {
    const tiny = combatTable({ structures: new Map(), units: data.units }, multipliers);
    const exact = (Math.sqrt(2) / 2) * ONE;
    expect(tiny.slack).toBeGreaterThanOrEqual(exact);
    expect(tiny.slack).toBeLessThanOrEqual(Math.ceil(exact) + 1);
  });

  it("rejects an out-of-table def", () => {
    expect(() => hitDamage(table, table.defCount, 0)).toThrow(RangeError);
    expect(() => hitDamage(table, 0, -1)).toThrow(RangeError);
  });
});
