import { describe, expect, it } from "vitest";
import { atTicks, expectGolden } from "../golden/golden";
import { PROBE_TICKS, runLevel } from "./support/level01ReplayScenario";

const SEED = 42;
const EARLY_TICKS = 100;

function probed(hashes: readonly string[]): Record<string, string> {
  return atTicks(PROBE_TICKS.slice(0, hashes.length), hashes);
}

describe("replay determinism of the shipped level-01 through createSimFromLevel", () => {
  const run = runLevel(SEED);

  it("produces identical hashes at the probe ticks for the same seed", () => {
    const earlyProbes = run.hashes.slice(0, 2);
    expect(runLevel(SEED, { ticks: EARLY_TICKS }).hashes).toEqual(earlyProbes);
  });

  it("matches the pinned golden hashes with the starting units and wyrms", () => {
    expectGolden("level01.shipped", probed(run.hashes));
  });

  it("keeps the wyrm-only early hashes when the level declares no starting units or structures", () => {
    const early = runLevel(SEED, {
      startingUnits: false,
      startingStructures: false,
      ticks: EARLY_TICKS,
    });
    expectGolden("control.level01.wyrms-only", probed(early.hashes));
  });
});

describe("level-01 without its wyrms, starting units and starting structures", () => {
  const quiet = runLevel(SEED, { wyrms: false, startingUnits: false, startingStructures: false });

  it("hurts a unit left in the open by the first storm, 40 ticks at 1 damage", () => {
    expect(quiet.hp).toBe(80 - 40);
  });

  it("keeps the bare golden hashes with the enemy AI running", () => {
    expectGolden("control.level01.bare", probed(quiet.hashes));
  });
});
