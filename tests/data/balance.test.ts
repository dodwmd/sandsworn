import { describe, expect, it } from "vitest";
import factions from "../../src/data/factions.json";
import levels from "../../src/data/levels/level-01.json";
import story from "../../src/data/story/level-01.json";
import structures from "../../src/data/structures.json";
import multipliersJson from "../../src/data/damageMultipliers.json";
import units from "../../src/data/units.json";
import { loadDamageMultipliers } from "../../src/data/damageMultipliers";
import { loadGameData } from "../../src/data/loader";
import type { UnitDef } from "../../src/data/schema";
import { damageMultiplier } from "../../src/sim/damage";

const multipliers = loadDamageMultipliers(multipliersJson);
const shipped = loadGameData({ factions, structures, units, levels: [levels], story });

/*
 * Lanchester square law: an army bought with a fixed budget has strength proportional to
 * hp * damage-per-tick / cost^2, so a unit whose index sits far above the rest dominates by
 * mass and one far below is never worth building. Range, speed and damage-type bonuses justify
 * some spread, but across both houses the highest index stays within this ratio of the lowest.
 */
const MAX_INDEX_SPREAD = 2.5;

interface Armed extends UnitDef {
  weapon: NonNullable<UnitDef["weapon"]>;
}

const combatUnits = [...shipped.units.values()].filter(
  (unit): unit is Armed => unit.weapon !== undefined,
);

function damagePerTick(unit: Armed): number {
  return unit.weapon.damage / unit.weapon.cooldown;
}

function index(unit: Armed): number {
  return (unit.hp * damagePerTick(unit)) / (unit.cost * unit.cost);
}

function bonus(attacker: Armed, target: UnitDef): number {
  return damageMultiplier(multipliers, attacker.weapon.damageType, target.armour) / 1000;
}

/*
 * Cost-for-cost strength of a over b under the Lanchester square law with the damage table
 * applied: above 1 means a budget spent on a beats the same budget spent on b.
 */
function matchup(a: Armed, b: Armed): number {
  const power = (x: Armed, y: Armed): number => x.hp * damagePerTick(x) * bonus(x, y);
  return (power(a, b) / power(b, a)) * (b.cost / a.cost) ** 2;
}

function dominates(a: Armed, b: Armed): boolean {
  const noWorse =
    a.cost <= b.cost &&
    a.hp >= b.hp &&
    damagePerTick(a) >= damagePerTick(b) &&
    a.weapon.range >= b.weapon.range &&
    a.speed >= b.speed;
  const better =
    a.cost < b.cost ||
    a.hp > b.hp ||
    damagePerTick(a) > damagePerTick(b) ||
    a.weapon.range > b.weapon.range ||
    a.speed > b.speed;
  return noWorse && better;
}

function victims(attacker: Armed): Armed[] {
  return combatUnits.filter((other) => other !== attacker && matchup(attacker, other) > 1);
}

function beaters(target: Armed): Armed[] {
  return combatUnits.filter((other) => victims(other).includes(target));
}

type Variant = [string, Armed, Armed];

function withWeapon(unit: Armed, change: Partial<Armed["weapon"]>): Armed {
  return { ...unit, weapon: { ...unit.weapon, ...change } };
}

function betterInOneStat(): Variant[] {
  const base = combatUnits[0];
  return [
    ["cost", { ...base, cost: base.cost - 1 }, base],
    ["hp", { ...base, hp: base.hp + 1 }, base],
    ["damage", withWeapon(base, { damage: base.weapon.damage + 1 }), base],
    ["range", withWeapon(base, { range: base.weapon.range + 1 }), base],
    ["speed", { ...base, speed: base.speed + 1 }, base],
  ];
}

function betterInOneStatWorseInAnother(): Variant[] {
  const base = combatUnits[0];
  const better = { ...base, hp: base.hp + 1 };
  return [
    ["cost", { ...better, cost: base.cost + 1 }, base],
    ["hp", { ...base, cost: base.cost - 1, hp: base.hp - 1 }, base],
    ["damage", withWeapon(better, { damage: base.weapon.damage - 1 }), base],
    ["range", withWeapon(better, { range: base.weapon.range - 1 }), base],
    ["speed", { ...better, speed: base.speed - 1 }, base],
  ];
}

describe("combat unit balance", () => {
  it("covers combat units of both houses", () => {
    const housesWithCombatUnits = [...shipped.factions.values()].filter((faction) =>
      combatUnits.some((unit) => faction.units.includes(unit.id)),
    );
    expect(housesWithCombatUnits).toHaveLength(2);
  });

  it("keeps the hp x damage / cost^2 index within the allowed spread", () => {
    const indices = combatUnits.map(index);
    const spread = Math.max(...indices) / Math.min(...indices);
    expect(spread).toBeLessThanOrEqual(MAX_INDEX_SPREAD);
  });

  it("has no unit that is better in every respect than another", () => {
    for (const a of combatUnits) {
      for (const b of combatUnits) expect(dominates(a, b), `${a.id} dominates ${b.id}`).toBe(false);
    }
  });

  it("has a counter for every armed unit", () => {
    for (const unit of combatUnits)
      expect(beaters(unit).length, `${unit.id} is countered`).toBeGreaterThan(0);
  });

  it("has no armed unit that beats every other", () => {
    for (const unit of combatUnits) {
      expect(victims(unit).length, `${unit.id} beats all`).toBeLessThan(combatUnits.length - 1);
    }
  });

  it("detects a unit that is better in every stat", () => {
    const weak = combatUnits[0];
    const strong: Armed = { ...weak, cost: weak.cost - 1, hp: weak.hp + 1 };
    expect(dominates(strong, weak)).toBe(true);
    expect(dominates(weak, strong)).toBe(false);
  });

  it.each(betterInOneStat())("detects a unit better only in %s", (_stat, strong, weak) => {
    expect(dominates(strong, weak)).toBe(true);
  });

  it.each(betterInOneStatWorseInAnother())(
    "does not call a unit dominant when it is worse in %s",
    (_stat, strong, weak) => {
      expect(dominates(strong, weak)).toBe(false);
    },
  );
});
