import { describe, expect, it } from "vitest";
import {
  DefIdSchema,
  FactionDefSchema,
  LevelDefSchema,
  StoryBeatSchema,
  StructureDefSchema,
  UnitDefSchema,
} from "../../src/data/schema";
import { loadGameData } from "../../src/data/loader";
import { DEF_ID_PATTERN } from "../../src/shared/def-id";
import factions from "../../src/data/factions.json";
import structures from "../../src/data/structures.json";
import units from "../../src/data/units.json";
import level from "../../src/data/levels/level-01.json";
import story from "../../src/data/story/level-01.json";

type Json = Record<string, unknown>;

interface IdField {
  name: string;
  schema: { safeParse: (value: unknown) => { success: boolean } };
  sample: Json;
  set: (sample: Json, id: unknown) => Json;
}

const barracks = structures.find((s) => s.id === "barracks") as Json;
const factionOnly = structures.find((s) => "factionOnly" in s) as Json;
const level01 = level as unknown as Json;
const enemy = level.enemy as unknown as Json;

const withEnemy = (patch: Json): Json => ({ ...level01, enemy: { ...enemy, ...patch } });

const fields: IdField[] = [
  {
    name: "faction.id",
    schema: FactionDefSchema,
    sample: factions[0],
    set: (s, id) => ({ ...s, id }),
  },
  {
    name: "faction.structures",
    schema: FactionDefSchema,
    sample: factions[0],
    set: (s, id) => ({ ...s, structures: [id] }),
  },
  {
    name: "faction.units",
    schema: FactionDefSchema,
    sample: factions[0],
    set: (s, id) => ({ ...s, units: [id] }),
  },
  {
    name: "structure.id",
    schema: StructureDefSchema,
    sample: barracks,
    set: (s, id) => ({ ...s, id }),
  },
  {
    name: "structure.requires",
    schema: StructureDefSchema,
    sample: barracks,
    set: (s, id) => ({ ...s, requires: [id] }),
  },
  {
    name: "structure.produces",
    schema: StructureDefSchema,
    sample: barracks,
    set: (s, id) => ({ ...s, produces: [id] }),
  },
  {
    name: "structure.factionOnly",
    schema: StructureDefSchema,
    sample: factionOnly,
    set: (s, id) => ({ ...s, factionOnly: id }),
  },
  {
    name: "unit.id",
    schema: UnitDefSchema,
    sample: units[0],
    set: (s, id) => ({ ...s, id }),
  },
  {
    name: "unit.producedBy",
    schema: UnitDefSchema,
    sample: units[0],
    set: (s, id) => ({ ...s, producedBy: [id] }),
  },
  { name: "level.id", schema: LevelDefSchema, sample: level01, set: (s, id) => ({ ...s, id }) },
  {
    name: "level.enemy.faction",
    schema: LevelDefSchema,
    sample: level01,
    set: (_s, id) => withEnemy({ faction: id }),
  },
  {
    name: "level.enemy.buildOrder",
    schema: LevelDefSchema,
    sample: level01,
    set: (_s, id) => withEnemy({ buildOrder: [id] }),
  },
  {
    name: "level.enemy.waves",
    schema: LevelDefSchema,
    sample: level01,
    set: (_s, id) => withEnemy({ waves: [{ tick: 1, units: [id] }] }),
  },
  {
    name: "level.storyRefs",
    schema: LevelDefSchema,
    sample: level01,
    set: (s, id) => ({ ...s, storyRefs: [id] }),
  },
  {
    name: "story.id",
    schema: StoryBeatSchema,
    sample: story[0],
    set: (s, id) => ({ ...s, id }),
  },
  {
    name: "story.levelId",
    schema: StoryBeatSchema,
    sample: story[0],
    set: (s, id) => ({ ...s, levelId: id }),
  },
  {
    name: "story.factionId",
    schema: StoryBeatSchema,
    sample: story[0],
    set: (s, id) => ({ ...s, factionId: id }),
  },
];

const badIds: [string, unknown][] = [
  ["empty", ""],
  ["65 characters", "a".repeat(65)],
  ["uppercase", "Mk2"],
  ["space", "mk 2"],
  ["underscore", "mk_2"],
  ["leading digit", "2mk"],
  ["leading hyphen", "-mk"],
  ["unicode", "mké"],
  ["number", 7],
  ["null", null],
];

describe("every schema id field", () => {
  it.each(fields)("$name accepts the real sample", ({ schema, sample }) => {
    expect(schema.safeParse(sample).success).toBe(true);
  });

  it.each(fields)("$name accepts a 64 character id", ({ schema, sample, set }) => {
    expect(schema.safeParse(set(sample, "a".repeat(64))).success).toBe(true);
  });

  describe.each(fields)("$name rejects", ({ schema, sample, set }) => {
    it.each(badIds)("%s", (_label, id) => {
      expect(schema.safeParse(set(sample, id)).success).toBe(false);
    });
  });
});

describe("DefIdSchema", () => {
  it("is built on the shared pattern", () => {
    const sources = DefIdSchema.def.checks?.map((check) => {
      const { pattern } = check._zod.def as { pattern?: RegExp };
      return pattern?.source;
    });
    expect(sources).toEqual([DEF_ID_PATTERN.source]);
  });

  it("names the pattern in the failure message", () => {
    const result = DefIdSchema.safeParse("Mk2");
    expect(result.success ? "" : result.error.issues[0]?.message).toContain("lowercase");
  });
});

describe("loadGameData with an invalid def id", () => {
  it("reports the path of the offending id", () => {
    const badUnits = units.map((u, i) => (i === 1 ? { ...u, id: "Mk2_tank" } : u));
    const raw = { factions, structures, units: badUnits, levels: [level], story };
    expect(() => loadGameData(raw)).toThrow(/- units\[1\]\.id: id must be lowercase letters/);
  });
});
