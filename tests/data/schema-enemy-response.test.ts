import { describe, expect, it } from "vitest";
import { MAX_RESPONSE_RADIUS } from "../../src/data/limits";
import { LevelDefSchema } from "../../src/data/schema";
import { level } from "./loaderFixtures";

const RESPONSE = { retreatLossPercent: 60, defenceRadius: 12 };

function parse(response: unknown): ReturnType<typeof LevelDefSchema.safeParse> {
  const base = level("l1", ["b1"]);
  return LevelDefSchema.safeParse({ ...base, enemy: { ...(base.enemy as object), response } });
}

const accepts = (response: unknown): boolean => parse(response).success;

describe("enemy.response", () => {
  it("is optional and accepts a full block", () => {
    expect(LevelDefSchema.safeParse(level("l1", ["b1"])).success).toBe(true);
    expect(accepts(RESPONSE)).toBe(true);
  });

  it("rejects unknown keys and missing fields", () => {
    expect(accepts({ ...RESPONSE, extra: 1 })).toBe(false);
    expect(accepts({ retreatLossPercent: 50 })).toBe(false);
    expect(accepts({ defenceRadius: 5 })).toBe(false);
  });

  it("retreatLossPercent accepts 1 to 100 whole percent only", () => {
    const at = (value: unknown): boolean => accepts({ ...RESPONSE, retreatLossPercent: value });
    expect([at(1), at(100), at(0), at(101), at(50.5), at("50")]).toEqual([
      true,
      true,
      false,
      false,
      false,
      false,
    ]);
  });

  it("defenceRadius accepts 1 to the limit whole tiles only", () => {
    const at = (value: unknown): boolean => accepts({ ...RESPONSE, defenceRadius: value });
    expect([at(1), at(MAX_RESPONSE_RADIUS), at(0), at(MAX_RESPONSE_RADIUS + 1), at(2.5)]).toEqual([
      true,
      true,
      false,
      false,
      false,
    ]);
  });
});
