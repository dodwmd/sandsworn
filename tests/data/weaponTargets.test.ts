import { describe, expect, it } from "vitest";
import type { z } from "zod";
import { WeaponDefSchema, type WeaponDef } from "../../src/data/schema";

const weapon: WeaponDef = {
  damage: 10,
  damageType: "small-arms",
  range: 4000,
  cooldown: 20,
  targets: ["ground"],
};

describe("weapon targets", () => {
  const parseTargets = (targets: unknown): z.ZodSafeParseResult<WeaponDef> =>
    WeaponDefSchema.safeParse({ ...weapon, targets });

  it("accepts several distinct targets", () => {
    expect(parseTargets(["ground", "structure"]).success).toBe(true);
  });

  it.each([
    ["an empty array", []],
    ["duplicate values", ["ground", "ground"]],
    ["an unknown value", ["ground", "orbit"]],
    ["the old scalar form", "ground"],
  ])("rejects %s", (_name, targets) => {
    expect(parseTargets(targets).success).toBe(false);
  });

  it("explains duplicates", () => {
    const result = parseTargets(["air", "air"]);
    expect(result.error?.issues[0]?.message).toBe("targets must not contain duplicates");
  });
});
