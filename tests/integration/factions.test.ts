import { describe, expect, it } from "vitest";
import { TICKS_PER_SECOND } from "../../src/shared/tickRate";
import { HOUSE_SCRIPTS } from "./support/houseScripts";
import { data, playHouse, type HouseRun } from "./support/houseRun";

const HOUSES = ["meridian", "tessarine"] as const;
const WINDOW_MIN_TICKS = 20 * 60 * TICKS_PER_SECOND;
const WINDOW_MAX_TICKS = 40 * 60 * TICKS_PER_SECOND;
const WIN_BUDGET_TICKS = 30000;
const MAX_WIN_RATIO = 1.1;
const MIN_UNIQUE_USED = 3;
const CHECKPOINT_TICK = 3000;

const runs: Record<(typeof HOUSES)[number], HouseRun> = {
  meridian: playHouse("meridian"),
  tessarine: playHouse("tessarine"),
};

function uniqueContent(own: string, rival: string): string[] {
  const ownDef = data.factions.get(own);
  const rivalDef = data.factions.get(rival);
  if (!ownDef || !rivalDef) throw new Error("shipped factions missing");
  const taken = new Set([...rivalDef.structures, ...rivalDef.units]);
  return [...ownDef.structures, ...ownDef.units].filter((id) => !taken.has(id));
}

function usedIds(run: HouseRun): Set<string> {
  return new Set([...run.placed, ...run.queuedUnits.keys()]);
}

function combatUnits(run: HouseRun): number {
  return [...run.queuedUnits]
    .filter(([id]) => id !== "harvester")
    .reduce((sum, [, count]) => sum + count, 0);
}

function meanUnitCost(run: HouseRun): number {
  return run.unitSpend / [...run.queuedUnits.values()].reduce((sum, count) => sum + count, 0);
}

describe.each(HOUSES)("the %s player on level-01", (house) => {
  const run = runs[house];
  const rival = house === "meridian" ? "tessarine" : "meridian";

  it("destroys the opposing house within the pinned budget", () => {
    expect(run.outcome).toBe("victory");
    expect(run.endTick).toBeLessThanOrEqual(WIN_BUDGET_TICKS);
  });

  it("wins inside the 20 to 40 minute window of SC-002", () => {
    expect(run.endTick).toBeGreaterThanOrEqual(WINDOW_MIN_TICKS);
    expect(run.endTick).toBeLessThanOrEqual(WINDOW_MAX_TICKS);
  });

  it("has every scripted structure standing by the checkpoint", () => {
    expect(run.structuresAt(CHECKPOINT_TICK)).toEqual(
      expect.arrayContaining([...HOUSE_SCRIPTS[house].structures]),
    );
  });

  it("has every command accepted except a placement briefly blocked by a walking unit", () => {
    expect(run.rejections.every((entry) => entry.endsWith(":invalidTile"))).toBe(true);
    expect(run.rejections.length).toBeLessThanOrEqual(1);
  });

  it("uses at least three entries that only its own build menus offer (SC-004)", () => {
    const used = usedIds(run);
    const unique = uniqueContent(house, rival);
    expect(unique.length).toBeGreaterThanOrEqual(MIN_UNIQUE_USED);
    expect(unique.filter((id) => used.has(id)).length).toBeGreaterThanOrEqual(MIN_UNIQUE_USED);
  });

  it("never builds or trains the other house's unique entries", () => {
    const used = usedIds(run);
    expect(uniqueContent(rival, house).filter((id) => used.has(id))).toEqual([]);
  });
});

describe("the two houses play differently", () => {
  const { meridian, tessarine } = runs;

  it("fields its first army sooner as the fast house than as the slow house", () => {
    expect(tessarine.firstArmyTick).toBeDefined();
    expect(meridian.firstArmyTick).toBeDefined();
    expect(tessarine.firstArmyTick ?? Infinity).toBeLessThan(meridian.firstArmyTick ?? 0);
  });

  it("builds a different set of structures", () => {
    expect(new Set(tessarine.placed)).not.toEqual(new Set(meridian.placed));
  });

  it("trains a different unit mix", () => {
    expect(new Set(tessarine.queuedUnits.keys())).not.toEqual(new Set(meridian.queuedUnits.keys()));
  });

  it("pays the list price as the armoured house and a discount as the cheap house", () => {
    expect(meridian.unitSpend).toBe(meridian.unitListSpend);
    expect(tessarine.unitSpend).toBeLessThan(tessarine.unitListSpend);
  });

  it("pays less per unit and fields more combat units as the cheap house", () => {
    expect(meanUnitCost(tessarine)).toBeLessThan(meanUnitCost(meridian));
    expect(combatUnits(tessarine)).toBeGreaterThan(combatUnits(meridian));
  });

  it("wins within a pinned ratio of the other house's time", () => {
    const [slow, fast] = [meridian.endTick, tessarine.endTick].sort((a, b) => b - a);
    expect(slow / fast).toBeLessThanOrEqual(MAX_WIN_RATIO);
  });
});
