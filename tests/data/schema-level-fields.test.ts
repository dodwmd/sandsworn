import { describe, expect, it } from "vitest";
import { MAX_HP } from "../../src/data/limits";
import { FactionDefSchema, LevelDefSchema, StormDefSchema } from "../../src/data/schema";
import { level, type Raw } from "./loaderFixtures";

function withLevel(extra: Raw): ReturnType<typeof LevelDefSchema.safeParse> {
  return LevelDefSchema.safeParse({ ...level("l1", []), ...extra });
}

function withEnemy(extra: Raw): ReturnType<typeof LevelDefSchema.safeParse> {
  const base = level("l1", []).enemy as Raw;
  return withLevel({ enemy: { ...base, ...extra } });
}

function faction(): Raw {
  return {
    id: "ash",
    name: "Ash",
    description: "d",
    playStyle: "p",
    color: "#aa0011",
    structures: [],
    units: [],
    modifiers: {},
  };
}

const storm = {
  warnTicks: 100,
  startTick: 500,
  durationTicks: 200,
  dir: 90,
  speed: 500,
  width: 8,
  damage: 2,
};

describe("level name", () => {
  it.each([
    ["empty", ""],
    ["blank", "   "],
  ])("rejects a %s name", (_label, name) => {
    expect(withLevel({ name }).success).toBe(false);
  });
});

describe("startingSlabs", () => {
  it("accepts a list of rectangles", () => {
    expect(withLevel({ startingSlabs: [{ x: 1, y: 2, w: 6, h: 6 }] }).success).toBe(true);
  });

  it("accepts none", () => {
    expect(withLevel({ startingSlabs: [] }).success).toBe(true);
  });

  it.each([
    ["missing", undefined],
    ["zero width", [{ x: 0, y: 0, w: 0, h: 1 }]],
    ["zero height", [{ x: 0, y: 0, w: 1, h: 0 }]],
    ["negative x", [{ x: -1, y: 0, w: 1, h: 1 }]],
    ["fractional", [{ x: 0, y: 0, w: 1.5, h: 1 }]],
    ["extra key", [{ x: 0, y: 0, w: 1, h: 1, z: 1 }]],
  ])("rejects %s", (_name, startingSlabs) => {
    expect(withLevel({ startingSlabs }).success).toBe(false);
  });
});

describe("storms", () => {
  it("accepts a storm schedule with a duration", () => {
    expect(withLevel({ storms: [storm] }).success).toBe(true);
  });

  it("requires the storms field", () => {
    expect(withLevel({ storms: undefined }).success).toBe(false);
  });

  it.each([
    ["warnTicks", 1_000_000],
    ["startTick", 1_000_000],
    ["durationTicks", 1_000_000],
    ["speed", 10_000],
    ["width", 1000],
    ["damage", MAX_HP],
  ])("accepts %s at its limit %s", (key, value) => {
    expect(StormDefSchema.safeParse({ ...storm, [key]: value }).success).toBe(true);
  });

  it.each([
    ["warnTicks", 1_000_001],
    ["startTick", 1_000_001],
    ["durationTicks", 1_000_001],
    ["speed", 10_001],
    ["width", 1001],
    ["damage", MAX_HP + 1],
  ])("rejects %s above its limit (%s)", (key, value) => {
    expect(StormDefSchema.safeParse({ ...storm, [key]: value }).success).toBe(false);
  });

  it.each([
    ["durationTicks", undefined],
    ["durationTicks", 0],
    ["durationTicks", 1.5],
    ["dir", 360],
    ["warnTicks", -1],
  ])("rejects %s = %s", (key, value) => {
    expect(StormDefSchema.safeParse({ ...storm, [key]: value }).success).toBe(false);
  });
});

describe("enemy faction and plans", () => {
  it("accepts the literal opposite", () => {
    expect(withEnemy({ faction: "opposite" }).success).toBe(true);
  });

  it("accepts a build order per faction", () => {
    expect(withEnemy({ buildOrder: { ash: ["power"], ember: ["turret"] } }).success).toBe(true);
  });

  it("accepts wave units per faction", () => {
    const waves = [{ tick: 20, units: { ash: ["trooper"], ember: [] } }];
    expect(withEnemy({ waves }).success).toBe(true);
  });

  it("rejects an invalid faction id key", () => {
    expect(withEnemy({ buildOrder: { "Bad Key": ["power"] } }).success).toBe(false);
  });
});

describe("reserved faction id", () => {
  const house = { ...faction(), id: "opposite" };

  it("rejects a faction named opposite", () => {
    expect(FactionDefSchema.safeParse(house).success).toBe(false);
  });

  it("accepts the same faction under another id", () => {
    expect(FactionDefSchema.safeParse({ ...house, id: "other" }).success).toBe(true);
  });
});

describe("win and lose conditions", () => {
  it("accepts the known conditions", () => {
    const known = {
      winCondition: "destroy-all-enemy-structures",
      loseCondition: "lose-all-player-structures",
    };
    expect(withLevel(known).success).toBe(true);
  });

  it.each([
    ["winCondition", "destroyAll"],
    ["winCondition", ""],
    ["loseCondition", "lose-all-player-structures-ish"],
  ])("rejects %s = %j", (key, value) => {
    expect(withLevel({ [key]: value }).success).toBe(false);
  });
});

const OBJECTIVE = {
  win: "Win",
  warnLast: "Careful",
  countSeen: "{count} standing",
  noneSpotted: "none yet",
  noneStanding: "none left",
};

describe("objective text", () => {
  it("accepts every objective line", () => {
    expect(withLevel({ objective: OBJECTIVE }).success).toBe(true);
  });

  it("accepts text of exactly 60 characters", () => {
    const sixty = "x".repeat(60);
    expect(withLevel({ objective: { ...OBJECTIVE, win: sixty } }).success).toBe(true);
  });

  it.each([
    ["missing", undefined],
    ["blank win", { ...OBJECTIVE, win: "  " }],
    ["blank warnLast", { ...OBJECTIVE, warnLast: "" }],
    ["blank noneSpotted", { ...OBJECTIVE, noneSpotted: "" }],
    ["blank noneStanding", { ...OBJECTIVE, noneStanding: " " }],
    ["61 characters", { ...OBJECTIVE, win: "x".repeat(61) }],
    ["count without placeholder", { ...OBJECTIVE, countSeen: "many standing" }],
    ["missing line", { win: "x", warnLast: "x" }],
    ["unknown key", { ...OBJECTIVE, extra: "x" }],
  ])("rejects %s", (_name, objective) => {
    expect(withLevel({ objective }).success).toBe(false);
  });
});
