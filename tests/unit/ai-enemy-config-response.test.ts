import { describe, expect, it } from "vitest";
import { enemyConfigFromLevel } from "../../src/ai/enemyConfig";
import { LevelDefSchema, StructureDefSchema, UnitDefSchema } from "../../src/data/schema";
import levelData from "../../src/data/levels/level-01.json";
import structureData from "../../src/data/structures.json";
import unitData from "../../src/data/units.json";

const level = LevelDefSchema.parse(levelData);
const structures = structureData.map((s) => StructureDefSchema.parse(s));
const units = unitData.map((u) => UnitDefSchema.parse(u));

describe("enemyConfigFromLevel response", () => {
  it("copies the authored response block", () => {
    const config = enemyConfigFromLevel(level, structures, units, "meridian");
    expect(level.enemy.response).toBeDefined();
    expect(config.response).toEqual(level.enemy.response);
  });

  it("leaves the response off when the level has none", () => {
    const bare = { ...level, enemy: { ...level.enemy, response: undefined } };
    expect(enemyConfigFromLevel(bare, structures, units, "meridian")).not.toHaveProperty(
      "response",
    );
  });
});
