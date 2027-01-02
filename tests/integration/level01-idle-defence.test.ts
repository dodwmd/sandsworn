import { describe, expect, it } from "vitest";
import { advanceTo, countsOf, startRun } from "./support/level01Run";
import { SEED, WIN_SCRIPT } from "./support/level01Script";

const AFTER_THE_WAVES_TICK = 16000;
const HOMEBOUND_SCRIPT = WIN_SCRIPT.filter(({ command }) => command.type !== "attackMove");

describe("level-01 army left at home against the AI waves (#612)", () => {
  const run = startRun(HOMEBOUND_SCRIPT, SEED);
  advanceTo(run, AFTER_THE_WAVES_TICK);
  const { structures, units } = countsOf(run);

  it("keeps the yard, both power plants, the refinery and both factories standing", () => {
    expect(structures).toMatchObject({ yard: 1, power: 2, refinery: 1, factory: 2 });
  });

  it("keeps at least one barracks", () => {
    expect(structures.barracks).toBeGreaterThanOrEqual(1);
  });

  it("loses no tank or artillery piece while it answers", () => {
    expect(units["medium-tank"]).toBe(12);
    expect(units.artillery).toBe(3);
  });

  it("has no rejected command", () => {
    expect(run.rejections).toEqual([]);
  });
});
