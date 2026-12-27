import { describe, expect, it } from "vitest";
import structures from "../../src/data/structures.json";
import { MAX_FOOTPRINT_SIDE } from "../../src/data/limits";
import { StructureDefSchema } from "../../src/data/schema";

const base = structures[0];

describe("structure footprint ceiling", () => {
  it.each(["w", "h"])("accepts %s at its ceiling and rejects one above", (side) => {
    const footprint = (size: number): object => ({ ...base.footprint, [side]: size });
    expect(
      StructureDefSchema.safeParse({ ...base, footprint: footprint(MAX_FOOTPRINT_SIDE) }).success,
    ).toBe(true);
    const result = StructureDefSchema.safeParse({
      ...base,
      footprint: footprint(MAX_FOOTPRINT_SIDE + 1),
    });
    expect(result.success).toBe(false);
    expect(result.error?.issues[0].path).toEqual(["footprint", side]);
  });

  it("allows 32 tiles per side, a chosen design limit well inside the fixed-point range", () => {
    expect(MAX_FOOTPRINT_SIDE).toBe(32);
  });

  it("keeps the squared diagonal of the largest footprint inside the fixed-point range", () => {
    expect(2 * MAX_FOOTPRINT_SIDE ** 2).toBeLessThan(2 ** 15);
  });
});
