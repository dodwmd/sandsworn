import { describe, expect, it } from "vitest";
import { rawGameContent } from "../../src/data/content";
import { loadGameData } from "../../src/data/loader";
import { MAX_HP } from "../../src/data/limits";

const WYRM_HP_FACTOR = 50;
const data = loadGameData(rawGameContent);

function highestOtherHp(): number {
  const others = [
    ...[...data.units.values()].filter((unit) => unit.class !== "worm"),
    ...data.structures.values(),
  ];
  return Math.max(...others.map((entry) => entry.hp));
}

describe("wyrm hit points", () => {
  it("are 50 times the highest hit points of any other unit or structure", () => {
    const wyrms = [...data.units.values()].filter((unit) => unit.class === "worm");
    expect(wyrms.length).toBeGreaterThan(0);
    for (const wyrm of wyrms) expect(wyrm.hp, wyrm.id).toBe(WYRM_HP_FACTOR * highestOtherHp());
  });

  it("stay within the validated hit point limit", () => {
    expect(WYRM_HP_FACTOR * highestOtherHp()).toBeLessThanOrEqual(MAX_HP);
  });
});
