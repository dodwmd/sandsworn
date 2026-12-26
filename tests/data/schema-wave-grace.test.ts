import { describe, expect, it } from "vitest";
import { LevelDefSchema } from "../../src/data/schema";
import { level } from "./loaderFixtures";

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
