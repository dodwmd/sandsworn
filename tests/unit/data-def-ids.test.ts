import { describe, expect, it } from "vitest";
import factions from "../../src/data/factions.json";
import structures from "../../src/data/structures.json";
import units from "../../src/data/units.json";
import level from "../../src/data/levels/level-01.json";
import { DefIdSchema } from "../../src/data/schema";
import { DEF_ID_PATTERN, MAX_DEF_ID_LENGTH, isDefId } from "../../src/shared/def-id";

interface IdSource {
  field: string;
  ids: string[];
}

const idSources: IdSource[] = [
  { field: "factions[].id", ids: factions.map((faction) => faction.id) },
  { field: "factions[].structures", ids: factions.flatMap((faction) => faction.structures) },
  { field: "factions[].units", ids: factions.flatMap((faction) => faction.units) },
  { field: "structures[].id", ids: structures.map((structure) => structure.id) },
  { field: "units[].id", ids: units.map((unit) => unit.id) },
  { field: "level.enemy.faction", ids: [level.enemy.faction] },
  { field: "level.enemy.buildOrder", ids: Object.values(level.enemy.buildOrder).flat() },
  {
    field: "level.enemy.waves[].units",
    ids: level.enemy.waves.flatMap((wave) => Object.values(wave.units).flat()),
  },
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

  it("accepts exactly what the sim accepts", () => {
    const probes = ["tank", "Mk2_tank", "a".repeat(64), "a".repeat(65), "", "2x", "-x", "é", "x y"];
    for (const probe of probes) {
      expect(DefIdSchema.safeParse(probe).success).toBe(isDefId(probe));
    }
  });

  it.each(["a", "z", "az09-za", "z9"])("accepts the class boundary id %s", (id) => {
    expect(isDefId(id)).toBe(true);
  });

  it("pins the length limit to the contract", () => {
    expect(MAX_DEF_ID_LENGTH).toBe(64);
  });

  it("accepts exactly 64 characters and rejects 65", () => {
    expect(isDefId("a".repeat(64))).toBe(true);
    expect(isDefId("a".repeat(65))).toBe(false);
  });
});
