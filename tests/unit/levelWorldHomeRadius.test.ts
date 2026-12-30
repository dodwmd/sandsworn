import { describe, expect, it } from "vitest";
import { rawGameContent } from "../../src/data/content";
import { loadGameData } from "../../src/data/loader";
import { createLevelWorld } from "../../src/sim/levelWorld";
import { aiLevel, aiWorld } from "./support/enemyAiFixture";

const SHIPPED_HOME_RADIUS = 14;

describe("the battle home radius of a level world", () => {
  it("comes from enemy.restraint.homeRadius of the shipped level-01", () => {
    const data = loadGameData(rawGameContent);
    const level = data.levels.get("level-01");
    if (!level) throw new Error("level-01 missing");
    const world = createLevelWorld(data, level, { seed: 1, factions: ["meridian", "tessarine"] });
    expect(level.enemy.restraint?.homeRadius).toBe(SHIPPED_HOME_RADIUS);
    expect(world.battle.homeRadius).toBe(SHIPPED_HOME_RADIUS);
  });

  it("stays at the default for a level without a restraint block", () => {
    expect(aiLevel.enemy.restraint).toBeDefined();
    const enemy = { ...aiLevel.enemy, restraint: undefined };
    expect(aiWorld({ ...aiLevel, enemy }).battle.homeRadius).toBe(12);
  });
});
