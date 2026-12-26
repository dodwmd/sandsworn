import { describe, expect, it } from "vitest";
import factions from "../../src/data/factions.json";
import level from "../../src/data/levels/level-01.json";
import { DEF_ID_PATTERN, MAX_DEF_ID_LENGTH, isDefId } from "../../src/sim/def-id";

interface IdSource {
  field: string;
  ids: string[];
}

const idSources: IdSource[] = [
  { field: "factions[].id", ids: factions.map((faction) => faction.id) },
  { field: "factions[].structures", ids: factions.flatMap((faction) => faction.structures) },
  { field: "factions[].units", ids: factions.flatMap((faction) => faction.units) },
  { field: "level.enemy.faction", ids: [level.enemy.faction] },
  { field: "level.enemy.buildOrder", ids: level.enemy.buildOrder },
  { field: "level.enemy.waves[].units", ids: level.enemy.waves.flatMap((wave) => wave.units) },
];

describe("content ids against the sim defId check", () => {
  it.each(idSources)("every id in $field is accepted", ({ ids }) => {
    expect(ids.length).toBeGreaterThan(0);
    const rejected = ids.filter((id) => !isDefId(id));
    expect(rejected).toEqual([]);
  });

  it("rejects ids the sim cannot address", () => {
    expect(isDefId("Mk2_tank")).toBe(false);
  });

  it("keeps the exported pattern and length limit in step", () => {
    expect(DEF_ID_PATTERN.test("a".repeat(MAX_DEF_ID_LENGTH))).toBe(true);
    expect(DEF_ID_PATTERN.test("a".repeat(MAX_DEF_ID_LENGTH + 1))).toBe(false);
  });
});
