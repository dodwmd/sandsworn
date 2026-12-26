import { describe, expect, it } from "vitest";
import { enemyConfigFromLevel } from "../../src/ai/enemyConfig";
import { DEFAULT_WAVE_GRACE_TICKS } from "../../src/ai/types";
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
  const config = enemyConfigFromLevel(level, structures, units);

  it("passes the authored grace to graceTicks", () => {
    expect(level.enemy.waveGraceTicks).toBe(900);
    expect(config.graceTicks).toBe(900);
  });

  it("maps build order and waves", () => {
    expect(config.buildOrder).toEqual(level.enemy.buildOrder);
    expect(config.waves).toEqual(level.enemy.waves);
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
    const config = enemyConfigFromLevel({ ...level, enemy }, structures, units);
    expect(config.graceTicks).toBe(DEFAULT_WAVE_GRACE_TICKS);
  });

  it("keeps an explicit zero", () => {
    expect(
      enemyConfigFromLevel(withEnemy({ waveGraceTicks: 0 }), structures, units).graceTicks,
    ).toBe(0);
  });

  it("passes any authored value through", () => {
    expect(
      enemyConfigFromLevel(withEnemy({ waveGraceTicks: 240 }), structures, units).graceTicks,
    ).toBe(240);
  });
});
