import { describe, expect, it, vi } from "vitest";
import { runLevel } from "./support/level01ReplayScenario";

const SEED = 42;
const BARE_LEVEL_BEFORE_RELIEF = ["ea539a65", "02b2b1ae", "f4d06d14", "c12b71fd"];

vi.mock("../../src/data/rules.json", () => ({
  default: {
    lowPowerBuildSpeed: 500,
    queueLimit: 5,
    moveVibration: 4,
    replacementHarvester: { intervalTicks: 1_000_000, harvester: "harvester", lifter: "lifter" },
  },
}));

describe("level-01 bare run with the replacement call never due", () => {
  const run = runLevel(SEED, { wyrms: false, startingUnits: false, startingStructures: false });

  it("keeps the hashes pinned before the replacement harvester existed", () => {
    expect(run.hashes).toEqual(BARE_LEVEL_BEFORE_RELIEF);
  });
});
