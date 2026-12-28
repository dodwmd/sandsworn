import { describe, expect, it } from "vitest";
import { runLevel } from "./support/level01ReplayScenario";

const SEED = 42;
const EARLY_TICKS = 100;
const WITH_STARTING_UNITS = ["83ba25df", "f9368471", "8518d23d", "1df99842"];
const WYRMS_ONLY = ["3118e727", "61b1a271", "7f693485", "1e064492"];
const BARE_LEVEL = ["7f827f1c", "5fe81c19", "1b953bca", "df75acd3"];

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
