import type { z } from "zod";
import { describe, expect, it } from "vitest";
import { LevelDefSchema, MAP_LEGEND } from "../../src/data/schema";
import { level } from "./loaderFixtures";

function parseMap(map: unknown): ReturnType<typeof LevelDefSchema.safeParse> {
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

  it("reports a row count that differs from the height", () => {
    expect(messages({ width: 2, height: 3, rows: ["..", ".."] })).toContainEqual({
      path: "map.rows",
      message: "2 rows, expected 3",
    });
  });

  it("reports an extra row", () => {
    expect(messages({ width: 2, height: 1, rows: ["..", ".."] })).toContainEqual({
      path: "map.rows",
      message: "2 rows, expected 1",
    });
  });

  it("reports a row of the wrong width at its index", () => {
    expect(messages({ width: 2, height: 2, rows: ["..", "..."] })).toContainEqual({
      path: "map.rows.1",
      message: "row is 3 characters wide, expected 2",
    });
  });

  it("reports an unknown legend character with its column", () => {
    expect(messages({ width: 3, height: 1, rows: [".x."] })).toContainEqual({
      path: "map.rows.0",
      message: "unknown legend character 'x' at column 1",
    });
  });

  it("rejects a non-string row", () => {
    expect(parseMap({ width: 1, height: 1, rows: [5] }).success).toBe(false);
  });
});
