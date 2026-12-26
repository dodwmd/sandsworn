import { describe, expect, it } from "vitest";
import type { z } from "zod";
import {
  FactionDefSchema,
  LevelDefSchema,
  StormDefSchema,
  StoryBeatKindSchema,
  StoryBeatSchema,
  StructureDefSchema,
  StructureFunctionSchema,
  TerrainSchema,
  UnitClassSchema,
  UnitDefSchema,
  WeaponDefSchema,
  WeaponTargetSchema,
  type FactionDef,
  type LevelDef,
  type StormDef,
  type StoryBeat,
  type StructureDef,
  type UnitDef,
  type WeaponDef,
} from "../../src/data/schema";

const weapon: WeaponDef = { damage: 10, range: 4000, cooldown: 20, targets: "ground" };

const faction: FactionDef = {
  id: "dune-clan",
  name: "Dune Clan",
  description: "Nomads",
  playStyle: "raiders",
  color: "#aa8844",
  structures: ["yard"],
  units: ["scout"],
  modifiers: { harvestRate: 1.1 },
};

const structure: StructureDef = {
  id: "yard",
  name: "Construction Yard",
  footprint: { w: 3, h: 3 },
  cost: 0,
  buildTime: 100,
  hp: 1000,
  power: 10,
  requires: [],
  function: "yard",
  produces: [],
};

const unit: UnitDef = {
  id: "scout",
  name: "Scout",
  class: "vehicle",
  cost: 100,
  buildTime: 50,
  hp: 80,
  speed: 250,
  sight: 6,
  weapon,
  producedBy: ["factory"],
};

const level: LevelDef = {
  id: "l1",
  name: "First Dune",
  map: { width: 2, height: 2, tiles: ["sand", "rock", "glint", "sand"] },
  playerStart: { x: 0, y: 0 },
  startingSupplies: 500,
  enemy: {
    faction: "dune-clan",
    start: { x: 1, y: 1 },
    buildOrder: ["yard"],
    waves: [{ tick: 600, units: ["scout"] }],
  },
  glintFields: [{ x: 1, y: 0, radius: 2, amount: 1000 }],
  wyrms: { count: 1, spawn: [{ x: 1, y: 1 }], params: { hunger: 3 } },
  winCondition: "destroyAll",
  loseCondition: "loseYard",
  storyRefs: ["b1"],
};

const beat: StoryBeat = {
  id: "b1",
  levelId: "l1",
  factionId: "dune-clan",
  kind: "briefing",
  title: "Arrival",
  paragraphs: ["The sands shift."],
};

const storm: StormDef = {
  warnTicks: 100,
  startTick: 500,
  dir: 90,
  speed: 500,
  width: 8,
  damage: 2,
};

function firstPath(schema: z.ZodType, value: unknown): string {
  const result = schema.safeParse(value);
  if (result.success) return "";
  return result.error.issues[0]?.path.join(".") ?? "";
}

const cases: [string, z.ZodType, object][] = [
  ["weapon", WeaponDefSchema, weapon],
  ["faction", FactionDefSchema, faction],
  ["structure", StructureDefSchema, structure],
  ["unit", UnitDefSchema, unit],
  ["level", LevelDefSchema, level],
  ["story beat", StoryBeatSchema, beat],
  ["storm", StormDefSchema, storm],
];

describe("valid samples", () => {
  it.each(cases)("%s parses", (_name, schema, sample) => {
    expect(schema.parse(sample)).toEqual(sample);
  });

  it("accepts a generated map", () => {
    const map = { width: 64, height: 64, generator: "dunes", seed: 7 };
    expect(LevelDefSchema.safeParse({ ...level, map }).success).toBe(true);
  });
});

describe("strictness", () => {
  it.each(cases)("%s rejects unknown keys", (_name, schema, sample) => {
    expect(schema.safeParse({ ...sample, typo: 1 }).success).toBe(false);
  });
});

describe("rejections report the failing path", () => {
  it("missing field", () => {
    const withoutHp: Partial<UnitDef> = { ...unit };
    delete withoutHp.hp;
    expect(firstPath(UnitDefSchema, withoutHp)).toBe("hp");
  });

  it("bad structure function enum", () => {
    expect(firstPath(StructureDefSchema, { ...structure, function: "farm" })).toBe("function");
  });

  it("bad unit class enum", () => {
    expect(firstPath(UnitDefSchema, { ...unit, class: "boat" })).toBe("class");
  });

  it("bad story kind enum", () => {
    expect(firstPath(StoryBeatSchema, { ...beat, kind: "epilogue" })).toBe("kind");
  });

  it("negative cost", () => {
    expect(firstPath(UnitDefSchema, { ...unit, cost: -1 })).toBe("cost");
  });

  it("negative hp", () => {
    expect(firstPath(StructureDefSchema, { ...structure, hp: -5 })).toBe("hp");
  });

  it("non-integer footprint", () => {
    const footprint = { w: 1.5, h: 2 };
    expect(firstPath(StructureDefSchema, { ...structure, footprint })).toBe("footprint.w");
  });

  it("tile count mismatch", () => {
    const map = { ...level.map, tiles: ["sand"] };
    expect(firstPath(LevelDefSchema, { ...level, map })).toContain("map");
  });
});

describe("enums", () => {
  it("expose exactly the documented values", () => {
    expect(StructureFunctionSchema.options).toEqual([
      "yard",
      "power",
      "refinery",
      "barracks",
      "factory",
      "airpad",
      "turret",
      "special",
    ]);
    expect(UnitClassSchema.options).toEqual(["infantry", "vehicle", "harvester", "air", "worm"]);
    expect(StoryBeatKindSchema.options).toEqual(["briefing", "debrief-win", "debrief-lose"]);
    expect(TerrainSchema.options).toEqual(["sand", "rock", "glint"]);
    expect(WeaponTargetSchema.options).toEqual(["ground", "air", "structure"]);
  });
});

describe("terrain enum", () => {
  it("rejects unknown terrain inside a map", () => {
    const map = { ...level.map, tiles: ["sand", "lava", "sand", "sand"] };
    expect(LevelDefSchema.safeParse({ ...level, map }).success).toBe(false);
  });
});
