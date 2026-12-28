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
    expect(run.hashes).toEqual(["6f71bbe7", "6915b351", "68c615a5", "0aac9e22"]);
  });
});

describe("level-01 without its wyrms", () => {
  const quiet = runLevel(SEED, false);

  it("hurts a unit left in the open by the first storm, 40 ticks at 1 damage", () => {
    expect(quiet.hp).toBe(80 - 40);
  });

  it("keeps the pre-wyrm golden hashes, so the wyrms alone moved the goldens", () => {
    expect(quiet.hashes).toEqual(["c85d78cc", "24af4579", "680f32da", "80e2fd53"]);
  });
});
