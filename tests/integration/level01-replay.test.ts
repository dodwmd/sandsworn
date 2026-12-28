import { describe, expect, it } from "vitest";
import { runLevel } from "./support/level01ReplayScenario";

const SEED = 42;
const EARLY_TICKS = 100;

describe("replay determinism of the shipped level-01 through createSimFromLevel", () => {
  const run = runLevel(SEED);

  it("produces identical hashes at the probe ticks for the same seed", () => {
    const earlyProbes = run.hashes.slice(0, 2);
    expect(runLevel(SEED, true, EARLY_TICKS).hashes).toEqual(earlyProbes);
  });

  it("matches the pinned golden hashes with the level's wyrms", () => {
    expect(run.hashes).toEqual(["3118e727", "3df46f83", "c0d5d02b", "1234cfb4"]);
  });
});

describe("level-01 without its wyrms", () => {
  const quiet = runLevel(SEED, false);

  it("hurts a unit left in the open by the first storm, 40 ticks at 1 damage", () => {
    expect(quiet.hp).toBe(80 - 40);
  });

  it("matches the pinned golden hashes", () => {
    expect(quiet.hashes).toEqual(["7f827f1c", "9183e3bb", "98c05049", "8ff9739c"]);
  });
});
