import type { z } from "zod";
import { describe, expect, it } from "vitest";
import levelData from "../../src/data/levels/level-01.json";
import { LevelDefSchema, MAP_LEGEND } from "../../src/data/schema";
import { level } from "./loaderFixtures";

type Parsed = ReturnType<typeof LevelDefSchema.safeParse>;

function withStructures(startingStructures: unknown): Parsed {
  return LevelDefSchema.safeParse({ ...level("l1", []), startingStructures });
}

const power = { structure: "power", x: 1, y: 2 };

describe("startingStructures", () => {
  it("accepts structure entries for both seats", () => {
    expect(withStructures({ player: [power], enemy: [power] }).success).toBe(true);
  });

  it("accepts a seat with no entries", () => {
    expect(withStructures({ player: [], enemy: [] }).success).toBe(true);
  });

  it("pins the per-seat limit at 12", () => {
    const entries = (n: number): unknown[] => Array.from({ length: n }, () => power);
    expect(withStructures({ player: entries(12), enemy: [] }).success).toBe(true);
    expect(withStructures({ player: entries(13), enemy: [] }).success).toBe(false);
  });

  it.each<[string, unknown]>([
    ["missing", undefined],
    ["a missing enemy seat", { player: [power] }],
    ["an unknown seat", { player: [], enemy: [], ally: [] }],
    ["a bad structure id", { player: [{ ...power, structure: "Not An Id" }], enemy: [] }],
    ["a negative x", { player: [{ ...power, x: -1 }], enemy: [] }],
    ["a fractional y", { player: [{ ...power, y: 1.5 }], enemy: [] }],
    ["a missing y", { player: [{ structure: "power", x: 1 }], enemy: [] }],
    ["an extra field", { player: [{ ...power, count: 2 }], enemy: [] }],
  ])("rejects %s", (_name, startingStructures) => {
    expect(withStructures(startingStructures).success).toBe(false);
  });
});

function withUnits(startingUnits: unknown): Parsed {
  return LevelDefSchema.safeParse({ ...level("l1", []), startingUnits });
}

const entry = { role: "harvester", count: 2 };

describe("startingUnits", () => {
  it("accepts role entries and explicit unit entries for both seats", () => {
    const units = {
      player: [entry, { unit: "infantry", count: 4 }],
      enemy: [{ role: "trooper", count: 1 }],
    };
    expect(withUnits(units).success).toBe(true);
  });

  it("accepts a seat with no entries", () => {
    expect(withUnits({ player: [], enemy: [] }).success).toBe(true);
  });

  it("pins the entry limit at 24", () => {
    expect(withUnits({ player: [{ ...entry, count: 24 }], enemy: [] }).success).toBe(true);
    expect(withUnits({ player: [{ ...entry, count: 25 }], enemy: [] }).success).toBe(false);
  });

  it.each<[string, unknown]>([
    ["missing", undefined],
    ["a missing enemy seat", { player: [entry] }],
    ["an unknown seat", { player: [], enemy: [], ally: [] }],
    ["a zero count", { player: [{ ...entry, count: 0 }], enemy: [] }],
    ["a negative count", { player: [{ ...entry, count: -1 }], enemy: [] }],
    ["a fractional count", { player: [{ ...entry, count: 1.5 }], enemy: [] }],
    ["an unknown role", { player: [{ role: "scout", count: 1 }], enemy: [] }],
    ["a bad unit id", { player: [{ unit: "Not An Id", count: 1 }], enemy: [] }],
    ["a role and a unit together", { player: [{ ...entry, unit: "infantry" }], enemy: [] }],
    ["an entry naming neither", { player: [{ count: 1 }], enemy: [] }],
  ])("rejects %s", (_name, startingUnits) => {
    expect(withUnits(startingUnits).success).toBe(false);
  });
});

function levelWithEnemy(extra: Record<string, unknown>): Record<string, unknown> {
  const base = level("l1", ["b1"]);
  return { ...base, enemy: { ...(base.enemy as object), ...extra } };
}

describe("enemy.waveGraceTicks", () => {
  it("is optional", () => {
    expect(LevelDefSchema.safeParse(levelWithEnemy({})).success).toBe(true);
  });

  it.each([0, 1, 600, 1200])("accepts %d", (value) => {
    const parsed = LevelDefSchema.safeParse(levelWithEnemy({ waveGraceTicks: value }));
    expect(parsed.success).toBe(true);
    expect(parsed.data?.enemy.waveGraceTicks).toBe(value);
  });

  it.each([-1, 1.5, "600", null, Number.NaN])("rejects %s", (value) => {
    const parsed = LevelDefSchema.safeParse(levelWithEnemy({ waveGraceTicks: value }));
    expect(parsed.success).toBe(false);
    expect(parsed.error?.issues[0]?.path).toEqual(["enemy", "waveGraceTicks"]);
  });
});

describe("wyrms.params", () => {
  const withParams = (params: object): unknown => ({
    ...levelData,
    wyrms: { ...levelData.wyrms, params },
  });
  const accepts = (params: object): boolean => LevelDefSchema.safeParse(withParams(params)).success;

  it("requires warningRange", () => {
    expect(accepts({})).toBe(false);
  });

  it("bounds warningRange from 1000 to 100000 thousandths", () => {
    expect([999, 1000, 100_000, 100_001].map((n) => accepts({ warningRange: n }))).toEqual([
      false,
      true,
      true,
      false,
    ]);
  });

  it("rejects other keys", () => {
    expect(accepts({ warningRange: 3000, hunger: 3 })).toBe(false);
  });
});

function parseMap(map: unknown): Parsed {
  return LevelDefSchema.safeParse({ ...level("l1", []), map });
}

interface Leaf {
  path: string;
  message: string;
}

function leaves(issues: readonly z.core.$ZodIssue[], prefix: PropertyKey[] = []): Leaf[] {
  return issues.flatMap((issue) => {
    const path = [...prefix, ...issue.path];
    if (issue.code === "invalid_union") return issue.errors.flatMap((e) => leaves(e, path));
    return [{ path: path.join("."), message: issue.message }];
  });
}

function messages(map: unknown): Leaf[] {
  const result = parseMap(map);
  return result.success ? [] : leaves(result.error.issues);
}

describe("map legend", () => {
  it("maps each character to one terrain", () => {
    expect(MAP_LEGEND).toEqual({ ".": "sand", "#": "rock", g: "glint" });
  });
});

describe("map rows", () => {
  it("expands row strings to row-major terrain tiles", () => {
    const parsed = parseMap({ width: 3, height: 2, rows: [".#g", "g#."] });
    expect(parsed.data?.map).toEqual({
      width: 3,
      height: 2,
      tiles: ["sand", "rock", "glint", "glint", "rock", "sand"],
    });
  });

  it("does not keep the rows on the parsed map", () => {
    const parsed = parseMap({ width: 1, height: 1, rows: ["#"] });
    expect(parsed.data?.map).not.toHaveProperty("rows");
  });

  it("rejects the old tiles form", () => {
    expect(parseMap({ width: 1, height: 1, tiles: ["rock"] }).success).toBe(false);
  });

  it.each([
    [
      "a row count that differs from the height",
      { width: 2, height: 3, rows: ["..", ".."] },
      "map.rows",
      "2 rows, expected 3",
    ],
    ["an extra row", { width: 2, height: 1, rows: ["..", ".."] }, "map.rows", "2 rows, expected 1"],
    [
      "a row of the wrong width at its index",
      { width: 2, height: 2, rows: ["..", "..."] },
      "map.rows.1",
      "row is 3 characters wide, expected 2",
    ],
    [
      "an unknown legend character with its column",
      { width: 3, height: 1, rows: [".x."] },
      "map.rows.0",
      "unknown legend character 'x' at column 1",
    ],
  ])("reports %s", (_name, map, path, message) => {
    expect(messages(map)).toContainEqual({ path, message });
  });

  it("rejects a non-string row", () => {
    expect(parseMap({ width: 1, height: 1, rows: [5] }).success).toBe(false);
  });
});
