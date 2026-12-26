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
  type StormDef,
  type StoryBeat,
  type StructureDef,
  type UnitDef,
  type WeaponDef,
} from "../../src/data/schema";

const weapon: WeaponDef = { damage: 10, range: 4000, cooldown: 20, targets: ["ground"] };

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
  sight: 5000,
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

const level = {
  id: "l1",
  name: "First Dune",
  map: { width: 2, height: 2, rows: [".#", "g."] },
  playerStart: { x: 0, y: 0 },
  startingSupplies: 500,
  startingSlabs: [{ x: 1, y: 0, w: 1, h: 1 }],
  storms: [
    {
      warnTicks: 100,
      startTick: 500,
      durationTicks: 200,
      dir: 90,
      speed: 500,
      width: 8,
      damage: 2,
    },
  ],
  enemy: {
    faction: "dune-clan",
    start: { x: 1, y: 1 },
    buildOrder: ["yard"],
    waves: [{ tick: 600, units: ["scout"] }],
  },
  glintFields: [{ x: 1, y: 0, radius: 2, amount: 1000 }],
  wyrms: { count: 1, spawn: [{ x: 1, y: 1 }], params: { hunger: 3 } },
  winCondition: "destroy-all-enemy-structures",
  loseCondition: "lose-all-player-structures",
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
  durationTicks: 200,
  dir: 90,
  speed: 500,
  width: 8,
  damage: 2,
};

function leafPaths(issues: readonly z.core.$ZodIssue[], prefix: PropertyKey[] = []): string[] {
  return issues.flatMap((issue) => {
    const path = [...prefix, ...issue.path];
    if (issue.code !== "invalid_union") return [path.join(".")];
    return issue.errors.flatMap((branch) => leafPaths(branch, path));
  });
}

function failingPaths(schema: z.ZodType, value: unknown): string[] {
  const result = schema.safeParse(value);
  return result.success ? [] : leafPaths(result.error.issues);
}

interface Entry {
  name: string;
  schema: z.ZodType;
  sample: object;
}

const entries: Entry[] = [
  { name: "weapon", schema: WeaponDefSchema, sample: weapon },
  { name: "faction", schema: FactionDefSchema, sample: faction },
  { name: "structure", schema: StructureDefSchema, sample: structure },
  { name: "unit", schema: UnitDefSchema, sample: unit },
  { name: "level", schema: LevelDefSchema, sample: level },
  { name: "story beat", schema: StoryBeatSchema, sample: beat },
  { name: "storm", schema: StormDefSchema, sample: storm },
];

describe("valid samples", () => {
  it.each(
    entries
      .filter((e) => e.schema !== LevelDefSchema)
      .map((e) => [e.name, e.schema, e.sample] as const),
  )("%s parses", (_name, schema, sample) => {
    expect(schema.parse(sample)).toEqual(sample);
  });

  it("level parses and expands its rows to tiles", () => {
    const parsed = LevelDefSchema.parse(level);
    expect(parsed.map).toEqual({ width: 2, height: 2, tiles: ["sand", "rock", "glint", "sand"] });
    expect(parsed.storms).toEqual(level.storms);
  });

  it("accepts a generated map", () => {
    const map = { width: 64, height: 64, generator: "dunes", seed: 7 };
    expect(LevelDefSchema.safeParse({ ...level, map }).success).toBe(true);
  });
});

const generatedMapLevel = {
  ...level,
  map: { width: 4, height: 4, generator: "dunes", seed: 1 },
};

const at = (...keys: string[]): string[] => keys;

const objectPaths: [string, z.ZodType, object, string[]][] = [
  ...entries.map((e): [string, z.ZodType, object, string[]] => [e.name, e.schema, e.sample, at()]),
  ["structure.footprint", StructureDefSchema, structure, at("footprint")],
  ["structure.weapon", StructureDefSchema, structure, at("weapon")],
  ["unit.weapon", UnitDefSchema, unit, at("weapon")],
  ["unit.harvest", UnitDefSchema, unit, at("harvest")],
  ["unit.lift", UnitDefSchema, unit, at("lift")],
  ["level.map (tiled)", LevelDefSchema, level, at("map")],
  ["level.map (generated)", LevelDefSchema, generatedMapLevel, at("map")],
  ["level.playerStart", LevelDefSchema, level, at("playerStart")],
  ["level.enemy", LevelDefSchema, level, at("enemy")],
  ["level.enemy.start", LevelDefSchema, level, at("enemy", "start")],
  ["level.enemy.waves[0]", LevelDefSchema, level, at("enemy", "waves", "0")],
  ["level.glintFields[0]", LevelDefSchema, level, at("glintFields", "0")],
  ["level.wyrms", LevelDefSchema, level, at("wyrms")],
  ["level.wyrms.spawn[0]", LevelDefSchema, level, at("wyrms", "spawn", "0")],
];

const numberPaths: [string, z.ZodType, object, string[]][] = [
  ["weapon.damage", WeaponDefSchema, weapon, at("damage")],
  ["weapon.range", WeaponDefSchema, weapon, at("range")],
  ["weapon.cooldown", WeaponDefSchema, weapon, at("cooldown")],
  ["structure.cost", StructureDefSchema, structure, at("cost")],
  ["structure.buildTime", StructureDefSchema, structure, at("buildTime")],
  ["structure.hp", StructureDefSchema, structure, at("hp")],
  ["structure.power", StructureDefSchema, structure, at("power")],
  ["structure.footprint.w", StructureDefSchema, structure, at("footprint", "w")],
  ["structure.footprint.h", StructureDefSchema, structure, at("footprint", "h")],
  ["unit.cost", UnitDefSchema, unit, at("cost")],
  ["unit.buildTime", UnitDefSchema, unit, at("buildTime")],
  ["unit.hp", UnitDefSchema, unit, at("hp")],
  ["unit.speed", UnitDefSchema, unit, at("speed")],
  ["unit.sight", UnitDefSchema, unit, at("sight")],
  ["unit.harvest.capacity", UnitDefSchema, unit, at("harvest", "capacity")],
  ["unit.harvest.rate", UnitDefSchema, unit, at("harvest", "rate")],
  ["unit.lift.capacity", UnitDefSchema, unit, at("lift", "capacity")],
  ["faction.modifiers", FactionDefSchema, faction, at("modifiers", "harvestRate")],
  ["storm.warnTicks", StormDefSchema, storm, at("warnTicks")],
  ["storm.startTick", StormDefSchema, storm, at("startTick")],
  ["storm.durationTicks", StormDefSchema, storm, at("durationTicks")],
  ["storm.dir", StormDefSchema, storm, at("dir")],
  ["storm.speed", StormDefSchema, storm, at("speed")],
  ["storm.width", StormDefSchema, storm, at("width")],
  ["storm.damage", StormDefSchema, storm, at("damage")],
  ["level.map.width", LevelDefSchema, level, at("map", "width")],
  ["level.map.height", LevelDefSchema, level, at("map", "height")],
  ["generated map.width", LevelDefSchema, generatedMapLevel, at("map", "width")],
  ["generated map.height", LevelDefSchema, generatedMapLevel, at("map", "height")],
  ["generated map.seed", LevelDefSchema, generatedMapLevel, at("map", "seed")],
  ["level.playerStart.x", LevelDefSchema, level, at("playerStart", "x")],
  ["level.playerStart.y", LevelDefSchema, level, at("playerStart", "y")],
  ["level.startingSupplies", LevelDefSchema, level, at("startingSupplies")],
  ["level.enemy.start.x", LevelDefSchema, level, at("enemy", "start", "x")],
  ["level.enemy.start.y", LevelDefSchema, level, at("enemy", "start", "y")],
  ["level.enemy.waves[0].tick", LevelDefSchema, level, at("enemy", "waves", "0", "tick")],
  ["level.glintFields[0].x", LevelDefSchema, level, at("glintFields", "0", "x")],
  ["level.glintFields[0].y", LevelDefSchema, level, at("glintFields", "0", "y")],
  ["level.glintFields[0].radius", LevelDefSchema, level, at("glintFields", "0", "radius")],
  ["level.glintFields[0].amount", LevelDefSchema, level, at("glintFields", "0", "amount")],
  ["level.wyrms.count", LevelDefSchema, level, at("wyrms", "count")],
  ["level.wyrms.spawn[0].x", LevelDefSchema, level, at("wyrms", "spawn", "0", "x")],
  ["level.wyrms.spawn[0].y", LevelDefSchema, level, at("wyrms", "spawn", "0", "y")],
  ["level.wyrms.params", LevelDefSchema, level, at("wyrms", "params", "hunger")],
];

function withValueAt(root: unknown, keys: string[], value: unknown): unknown {
  if (keys.length === 0) return value;
  const [head = "", ...rest] = keys;
  const copy = structuredClone(root) as Record<string, unknown>;
  copy[head] = withValueAt(copy[head], rest, value);
  return copy;
}

function valueAt(root: unknown, keys: string[]): unknown {
  return keys.reduce<unknown>((node, key) => (node as Record<string, unknown>)[key], root);
}

describe("strictness", () => {
  it.each(objectPaths)("%s rejects unknown keys", (_name, schema, sample, path) => {
    const object = valueAt(sample, path) as object;
    const mutated = withValueAt(sample, path, { ...object, typo: 1 });
    expect(schema.safeParse(mutated).success).toBe(false);
  });

  it("rejects a map with both tiles and generator", () => {
    const map = { ...level.map, generator: "dunes", seed: 1 };
    expect(LevelDefSchema.safeParse({ ...level, map }).success).toBe(false);
  });
});

describe("integers only", () => {
  it.each(numberPaths)("%s rejects a float", (_name, schema, sample, path) => {
    const mutated = withValueAt(sample, path, 1.5);
    expect(failingPaths(schema, mutated)).toContain(path.join("."));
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
    ["dir below range", StormDefSchema, { ...storm, dir: -1 }, "dir"],
    ["dir above range", StormDefSchema, { ...storm, dir: 360 }, "dir"],
    ["bad color", FactionDefSchema, { ...faction, color: "red" }, "color"],
    ["fractional power", StructureDefSchema, { ...structure, power: 1.5 }, "power"],
    ["fractional dir", StormDefSchema, { ...storm, dir: 90.5 }, "dir"],
    [
      "fractional seed",
      LevelDefSchema,
      { ...level, map: { width: 4, height: 4, generator: "dunes", seed: 0.5 } },
      "map.seed",
    ],
    ["empty id", UnitDefSchema, { ...unit, id: "" }, "id"],
    ["no paragraphs", StoryBeatSchema, { ...beat, paragraphs: [] }, "paragraphs"],
    ["empty paragraph", StoryBeatSchema, { ...beat, paragraphs: [""] }, "paragraphs.0"],
    [
      "tile count mismatch",
      LevelDefSchema,
      { ...level, map: { ...level.map, tiles: ["sand"] } },
      "map.tiles",
    ],
  ];

  it.each(rejected)("%s", (_name, schema, value, path) => {
    expect(failingPaths(schema, value)).toContain(path);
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
