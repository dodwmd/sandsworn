import { describe, expect, it } from "vitest";
import { MAX_STARTING_UNITS_PER_ENTRY } from "../../src/data/limits";
import { LevelDefSchema } from "../../src/data/schema";
import { level } from "./loaderFixtures";

function withUnits(startingUnits: unknown): ReturnType<typeof LevelDefSchema.safeParse> {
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

  it("accepts the largest count", () => {
    const units = { player: [{ ...entry, count: MAX_STARTING_UNITS_PER_ENTRY }], enemy: [] };
    expect(withUnits(units).success).toBe(true);
  });

  it.each<[string, unknown]>([
    ["missing", undefined],
    ["a missing enemy seat", { player: [entry] }],
    ["an unknown seat", { player: [], enemy: [], ally: [] }],
    ["a zero count", { player: [{ ...entry, count: 0 }], enemy: [] }],
    ["a negative count", { player: [{ ...entry, count: -1 }], enemy: [] }],
    ["a fractional count", { player: [{ ...entry, count: 1.5 }], enemy: [] }],
    [
      "a count over the limit",
      { player: [{ ...entry, count: MAX_STARTING_UNITS_PER_ENTRY + 1 }], enemy: [] },
    ],
    ["an unknown role", { player: [{ role: "scout", count: 1 }], enemy: [] }],
    ["a bad unit id", { player: [{ unit: "Not An Id", count: 1 }], enemy: [] }],
    ["a role and a unit together", { player: [{ ...entry, unit: "infantry" }], enemy: [] }],
    ["an entry naming neither", { player: [{ count: 1 }], enemy: [] }],
  ])("rejects %s", (_name, startingUnits) => {
    expect(withUnits(startingUnits).success).toBe(false);
  });
});
