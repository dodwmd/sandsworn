import { describe, expect, it } from "vitest";
import factions from "../../src/data/factions.json";
import levels from "../../src/data/levels/level-01.json";
import story from "../../src/data/story/level-01.json";
import structures from "../../src/data/structures.json";
import units from "../../src/data/units.json";
import { loadGameData } from "../../src/data/loader";
import type { UnitDef } from "../../src/data/schema";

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
});
