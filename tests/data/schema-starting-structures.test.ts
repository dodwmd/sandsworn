import { describe, expect, it } from "vitest";
import { LevelDefSchema } from "../../src/data/schema";
import { level } from "./loaderFixtures";

function withStructures(startingStructures: unknown): ReturnType<typeof LevelDefSchema.safeParse> {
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
