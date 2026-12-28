import { describe, expect, it } from "vitest";
import { runLevel } from "./support/level01ReplayScenario";

const SEED = 42;
const EARLY_TICKS = 100;
const WITH_STARTING_UNITS = ["802744ca", "5da43360", "ac6ae240", "c03e1583"];
const WYRMS_ONLY = ["43fe9b92", "cb5fb8b0", "7f2c9b00", "7b361e5b"];
const BARE_LEVEL = ["8d8a2875", "2b8b5cfc", "34694caf", "d3e1e33a"];

describe("replay determinism of the shipped level-01 through createSimFromLevel", () => {
  const run = runLevel(SEED);

  it("produces identical hashes at the probe ticks for the same seed", () => {
    const earlyProbes = run.hashes.slice(0, 2);
    expect(runLevel(SEED, { ticks: EARLY_TICKS }).hashes).toEqual(earlyProbes);
  });

  it("matches the pinned golden hashes with the starting units and wyrms", () => {
    expect(run.hashes).toEqual(WITH_STARTING_UNITS);
  });

  it("keeps the wyrm-only early hashes when the level declares no starting units", () => {
    const early = runLevel(SEED, { startingUnits: false, ticks: EARLY_TICKS });
    expect(early.hashes).toEqual(WYRMS_ONLY.slice(0, 2));
  });
});

describe("level-01 without its wyrms and starting units", () => {
  const quiet = runLevel(SEED, { wyrms: false, startingUnits: false });

  it("hurts a unit left in the open by the first storm, 40 ticks at 1 damage", () => {
    expect(quiet.hp).toBe(80 - 40);
  });

  it("keeps the bare golden hashes, so wyrms and starting units alone moved the goldens", () => {
    expect(quiet.hashes).toEqual(BARE_LEVEL);
  });
});
