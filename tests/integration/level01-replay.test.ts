import { describe, expect, it } from "vitest";
import { runLevel } from "./support/level01ReplayScenario";

const SEED = 42;
const EARLY_TICKS = 100;
const WITH_STARTING_UNITS = ["0fb3b920", "855738d5", "fabca4a5", "f2b9b765"];
const WYRMS_ONLY = ["4db40198", "3d75b783"];
const BARE_LEVEL = ["ea539a65", "02b2b1ae", "62cdb6e0", "515fa160"];

describe("replay determinism of the shipped level-01 through createSimFromLevel", () => {
  const run = runLevel(SEED);

  it("produces identical hashes at the probe ticks for the same seed", () => {
    const earlyProbes = run.hashes.slice(0, 2);
    expect(runLevel(SEED, { ticks: EARLY_TICKS }).hashes).toEqual(earlyProbes);
  });

  it("matches the pinned golden hashes with the starting units and wyrms", () => {
    expect(run.hashes).toEqual(WITH_STARTING_UNITS);
  });

  it("keeps the wyrm-only early hashes when the level declares no starting units or structures", () => {
    const early = runLevel(SEED, {
      startingUnits: false,
      startingStructures: false,
      ticks: EARLY_TICKS,
    });
    expect(early.hashes).toEqual(WYRMS_ONLY);
  });
});

describe("level-01 without its wyrms, starting units and starting structures", () => {
  const quiet = runLevel(SEED, { wyrms: false, startingUnits: false, startingStructures: false });

  it("hurts a unit left in the open by the first storm, 40 ticks at 1 damage", () => {
    expect(quiet.hp).toBe(80 - 40);
  });

  it("keeps the bare golden hashes with the enemy AI running", () => {
    expect(quiet.hashes).toEqual(BARE_LEVEL);
  });
});
