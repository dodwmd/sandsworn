import { describe, expect, it } from "vitest";
import { enemyConfigFromLevel } from "../../src/ai/enemyConfig";
import {
  LevelDefSchema,
  StructureDefSchema,
  UnitDefSchema,
  type LevelDef,
} from "../../src/data/schema";
import levelData from "../../src/data/levels/level-01.json";
import structureData from "../../src/data/structures.json";
import unitData from "../../src/data/units.json";

const level = LevelDefSchema.parse(levelData);
const structures = structureData.map((s) => StructureDefSchema.parse(s));
const units = unitData.map((u) => UnitDefSchema.parse(u));

function withRestraint(restraint: LevelDef["enemy"]["restraint"]): LevelDef {
  return { ...level, enemy: { ...level.enemy, restraint } };
}

describe("enemyConfigFromLevel restraint", () => {
  it("copies the authored gate, probe and defence for the house", () => {
    const authored = level.enemy.restraint;
    const { restraint } = enemyConfigFromLevel(level, structures, units, "meridian");
    expect(restraint).toEqual({
      sightRadius: authored?.sightRadius,
      fallbackTick: authored?.fallbackTick,
      probe: { tick: authored?.probe?.tick, units: ["scout-buggy"] },
      defence: authored?.defence,
    });
  });

  it("resolves a per-house probe list to the house that is playing", () => {
    const probe = { tick: 100, units: { meridian: ["infantry"], tessarine: ["scout-buggy"] } };
    const custom = withRestraint({ sightRadius: 5, fallbackTick: 9, probe });
    expect(
      enemyConfigFromLevel(custom, structures, units, "meridian").restraint?.probe?.units,
    ).toEqual(["infantry"]);
    expect(
      enemyConfigFromLevel(custom, structures, units, "tessarine").restraint?.probe?.units,
    ).toEqual(["scout-buggy"]);
  });

  it("leaves the probe and the defence out when the level has none", () => {
    const custom = withRestraint({ sightRadius: 5, fallbackTick: 9 });
    const { restraint } = enemyConfigFromLevel(custom, structures, units, "meridian");
    expect(restraint).toEqual({ sightRadius: 5, fallbackTick: 9 });
  });

  it("has no restraint at all when the level has none", () => {
    const config = enemyConfigFromLevel(withRestraint(undefined), structures, units, "meridian");
    expect(config.restraint).toBeUndefined();
  });
});
