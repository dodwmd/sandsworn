import { describe, expect, it } from "vitest";
import { LevelDefSchema } from "../../src/data/schema";
import levelData from "../../src/data/levels/level-01.json";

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
