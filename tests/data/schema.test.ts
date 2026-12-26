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
  modifiers: { harvestRate: 1100 },
  specialAbility: "sandcall",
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
  factionOnly: "dune-clan",
};

const unit: UnitDef = {
  id: "scout",
  name: "Scout",
  class: "vehicle",
  cost: 100,
  buildTime: 50,
  hp: 80,
  speed: 250,
  sight: 6000,
  weapon,
  harvest: { capacity: 700, rate: 50 },
  lift: { capacity: 2 },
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
  speaker: "Elder",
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
  const rejected: [string, z.ZodType, object, string][] = [
    ["missing hp", UnitDefSchema, { ...unit, hp: undefined }, "hp"],
    ["bad structure function", StructureDefSchema, { ...structure, function: "farm" }, "function"],
    ["bad unit class", UnitDefSchema, { ...unit, class: "boat" }, "class"],
    ["bad story kind", StoryBeatSchema, { ...beat, kind: "epilogue" }, "kind"],
    ["negative cost", UnitDefSchema, { ...unit, cost: -1 }, "cost"],
    ["zero hp", StructureDefSchema, { ...structure, hp: 0 }, "hp"],
    ["negative hp", StructureDefSchema, { ...structure, hp: -5 }, "hp"],
    [
      "non-integer footprint",
      StructureDefSchema,
      { ...structure, footprint: { w: 1.5, h: 2 } },
      "footprint.w",
    ],
    [
      "non-integer count",
      LevelDefSchema,
      { ...level, wyrms: { ...level.wyrms, count: 1.5 } },
      "wyrms.count",
    ],
    ["dir below range", StormDefSchema, { ...storm, dir: -1 }, "dir"],
    ["dir above range", StormDefSchema, { ...storm, dir: 360 }, "dir"],
    ["bad color", FactionDefSchema, { ...faction, color: "red" }, "color"],
    [
      "float modifier",
      FactionDefSchema,
      { ...faction, modifiers: { harvestRate: 1.1 } },
      "modifiers.harvestRate",
    ],
    [
      "float wyrm param",
      LevelDefSchema,
      { ...level, wyrms: { ...level.wyrms, params: { hunger: 0.5 } } },
      "wyrms.params.hunger",
    ],
    [
      "tile count mismatch",
      LevelDefSchema,
      { ...level, map: { ...level.map, tiles: ["sand"] } },
      "map.tiles",
    ],
  ];

  it.each(rejected)("%s", (_name, schema, value, path) => {
    expect(firstPath(schema, value)).toBe(path);
  });
});

describe("nested strictness", () => {
  const withTypo: [string, z.ZodType, object][] = [
    ["footprint", StructureDefSchema, { ...structure, footprint: { w: 1, h: 1, d: 1 } }],
    ["structure weapon", StructureDefSchema, { ...structure, weapon: { ...weapon, typo: 1 } }],
    ["unit weapon", UnitDefSchema, { ...unit, weapon: { ...weapon, typo: 1 } }],
    ["unit harvest", UnitDefSchema, { ...unit, harvest: { capacity: 1, rate: 1, typo: 1 } }],
    ["tiled map", LevelDefSchema, { ...level, map: { ...level.map, typo: 1 } }],
    [
      "generated map",
      LevelDefSchema,
      { ...level, map: { width: 4, height: 4, generator: "dunes", seed: 1, typo: 1 } },
    ],
    ["enemy", LevelDefSchema, { ...level, enemy: { ...level.enemy, typo: 1 } }],
  ];

  it.each(withTypo)("%s rejects unknown keys", (_name, schema, value) => {
    expect(schema.safeParse(value).success).toBe(false);
  });

  it("rejects a map with both tiles and generator", () => {
    const map = { ...level.map, generator: "dunes", seed: 1 };
    expect(LevelDefSchema.safeParse({ ...level, map }).success).toBe(false);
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
