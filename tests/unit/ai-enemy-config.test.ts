import { describe, expect, it } from "vitest";
import { enemyConfigFromLevel } from "../../src/ai/enemyConfig";
import { DEFAULT_WAVE_GRACE_TICKS, NO_SURPLUS } from "../../src/ai/types";
import { enemyBuildOrder, enemyWaves } from "../../src/data/enemyPlan";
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

function withEnemy(extra: Partial<LevelDef["enemy"]>): LevelDef {
  return { ...level, enemy: { ...level.enemy, ...extra } };
}

describe("enemyConfigFromLevel with level-01", () => {
  const config = enemyConfigFromLevel(level, structures, units, "tessarine");

  it("passes the authored grace to graceTicks", () => {
    expect(level.enemy.waveGraceTicks).toBe(900);
    expect(config.graceTicks).toBe(900);
  });

  it("maps the build order and waves of the faction", () => {
    expect(config.buildOrder).toEqual(enemyBuildOrder(level, "tessarine"));
    expect(config.waves).toEqual(enemyWaves(level, "tessarine"));
  });

  it("maps the other faction to its own build order and waves", () => {
    const other = enemyConfigFromLevel(level, structures, units, "meridian");
    expect(other.buildOrder).toEqual(enemyBuildOrder(level, "meridian"));
    expect(other.buildOrder).not.toEqual(config.buildOrder);
    expect(other.waves).toEqual(enemyWaves(level, "meridian"));
  });

  it("targets the player start", () => {
    expect(config.attackTarget).toEqual(level.playerStart);
  });

  it("maps every structure and unit def to the fields the AI reads", () => {
    expect(config.structures).toEqual(
      structures.map((s) => ({
        id: s.id,
        cost: s.cost,
        requires: s.requires,
        function: s.function,
        produces: s.produces,
      })),
    );
    expect(config.units).toEqual(units.map((u) => ({ id: u.id, cost: u.cost, class: u.class })));
  });
});

describe("enemyConfigFromLevel grace", () => {
  it("uses the default when the level omits it", () => {
    const enemy = Object.fromEntries(
      Object.entries(level.enemy).filter(([key]) => key !== "waveGraceTicks"),
    ) as LevelDef["enemy"];
    const config = enemyConfigFromLevel({ ...level, enemy }, structures, units, "tessarine");
    expect(config.graceTicks).toBe(DEFAULT_WAVE_GRACE_TICKS);
  });

  it("keeps an explicit zero", () => {
    expect(
      enemyConfigFromLevel(withEnemy({ waveGraceTicks: 0 }), structures, units, "tessarine")
        .graceTicks,
    ).toBe(0);
  });

  it("passes any authored value through", () => {
    expect(
      enemyConfigFromLevel(withEnemy({ waveGraceTicks: 240 }), structures, units, "tessarine")
        .graceTicks,
    ).toBe(240);
  });
});

describe("enemyConfigFromLevel surplus", () => {
  it("maps the authored threshold, cap and the house's own pool", () => {
    const surplus = level.enemy.surplus;
    const config = enemyConfigFromLevel(level, structures, units, "meridian");
    expect(config.surplus.bankThreshold).toBe(surplus?.bankThreshold);
    expect(config.surplus.maxSpareUnits).toBe(surplus?.maxSpareUnits);
    expect(config.surplus.units).toContain("meridian-bulwark-tank");
    expect(config.surplus.units).not.toContain("tessarine-ridge-skiff");
  });

  it("switches surplus production off when the level has none", () => {
    const enemy = Object.fromEntries(
      Object.entries(level.enemy).filter(([key]) => key !== "surplus"),
    ) as LevelDef["enemy"];
    const config = enemyConfigFromLevel({ ...level, enemy }, structures, units, "tessarine");
    expect(config.surplus).toEqual(NO_SURPLUS);
  });
});
