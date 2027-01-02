import { describe, expect, it } from "vitest";
import { TICKS_PER_SECOND } from "../../src/shared/tickRate";
import { createSimFromInit } from "../../src/worker/simFactory";
import { HUMAN } from "./support/houseView";
import { data, defs } from "./support/houseData";
import { HOUSE_SCRIPTS } from "./support/houseScripts";
import { playHouse, type HouseRun } from "./support/houseRun";

const HOUSES = ["meridian", "tessarine"] as const;
type House = (typeof HOUSES)[number];
const RIVAL: Record<House, House> = { meridian: "tessarine", tessarine: "meridian" };
const LATEST_MINUTES = 40;
const WINDOW_MAX_TICKS = LATEST_MINUTES * 60 * TICKS_PER_SECOND;
const HELD_WAVE_TICKS = 24000;
const WIN_BUDGET_TICKS = 28000;
const MIN_UNIQUE_USED = 3;
const CHECKPOINT_TICK = 3000;
const PER_MILLE = 1000;

const runs: Record<House, HouseRun> = {
  meridian: playHouse("meridian"),
  tessarine: playHouse("tessarine"),
};

function faction(id: string): NonNullable<ReturnType<typeof data.factions.get>> {
  const found = data.factions.get(id);
  if (!found) throw new Error(`shipped faction ${id} missing`);
  return found;
}

function uniqueContent(own: string, rival: string): string[] {
  const taken = new Set([...faction(rival).structures, ...faction(rival).units]);
  return [...faction(own).structures, ...faction(own).units].filter((id) => !taken.has(id));
}

function usedIds(run: HouseRun): Set<string> {
  return new Set([...run.placed, ...run.queuedUnits.keys()]);
}

function scaled(value: number, perMille: number): number {
  return Math.floor((value * perMille) / PER_MILLE);
}

function rejectionOf(house: House, command: unknown): string | undefined {
  const rival = RIVAL[house];
  const sim = createSimFromInit({
    type: "init",
    level: "level-01",
    factions: [house, rival],
    seed: 42,
  });
  sim.submit(command, HUMAN);
  const rejected = sim.step().find((event) => event.type === "commandRejected");
  return rejected?.type === "commandRejected" ? rejected.reason : undefined;
}

describe.each(HOUSES)("the %s player on level-01", (house) => {
  const run = runs[house];
  const { modifiers } = faction(house);

  it("destroys the opposing house within the pinned budget, after the script's held first wave", () => {
    expect(run.outcome).toBe("victory");
    expect(run.endTick).toBeGreaterThanOrEqual(HELD_WAVE_TICKS);
    expect(run.endTick).toBeLessThanOrEqual(WIN_BUDGET_TICKS);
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

  it("script uses at least three entries that only its own build menus offer (SC-004)", () => {
    const used = usedIds(run);
    const unique = uniqueContent(house, RIVAL[house]);
    expect(unique.length).toBeGreaterThanOrEqual(MIN_UNIQUE_USED);
    expect(unique.filter((id) => used.has(id)).length).toBeGreaterThanOrEqual(MIN_UNIQUE_USED);
  });

  it("is charged, built and healthed by its own faction modifiers in the sim", () => {
    expect(run.unitItems.length).toBeGreaterThan(0);
    for (const { unitId, cost, hp, buildSpeed } of run.unitItems) {
      const unit = defs.unit(unitId)?.def;
      expect(cost).toBe(scaled(unit?.cost ?? NaN, modifiers.unitCost));
      expect(hp).toBe(Math.max(1, scaled(unit?.hp ?? NaN, modifiers.unitHealth)));
      expect(buildSpeed).toBe(modifiers.buildSpeed);
    }
  });

  it("is refused the other house's unique structures by the sim", () => {
    const [firstUnique] = uniqueContent(RIVAL[house], house).filter((id) => defs.structure(id));
    const command = { type: "queueStructure", player: HUMAN, structureId: firstUnique };
    expect(rejectionOf(house, command)).toBe("notAllowed");
  });
});

describe("the two houses differ in play", () => {
  it("fields its first army sooner as the fast house than as the slow house", () => {
    const { meridian, tessarine } = runs;
    expect(tessarine.firstArmyTick).toBeDefined();
    expect(meridian.firstArmyTick).toBeDefined();
    expect(tessarine.firstArmyTick ?? Infinity).toBeLessThan(meridian.firstArmyTick ?? 0);
  });

  it("has different modifiers in the shipped data for cost, build speed and health", () => {
    const [slow, fast] = [faction("meridian").modifiers, faction("tessarine").modifiers];
    expect(fast.unitCost).toBeLessThan(slow.unitCost);
    expect(fast.buildSpeed).toBeGreaterThan(slow.buildSpeed);
    expect(fast.unitHealth).toBeLessThan(slow.unitHealth);
  });
});
