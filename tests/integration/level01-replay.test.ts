import { describe, expect, it } from "vitest";
import { runLevel } from "./support/level01ReplayScenario";

const SEED = 42;
const PRE_STARTING_UNITS_GOLDEN = ["c85d78cc", "24af4579", "680f32da", "80e2fd53"];
const NEW_GOLDEN = ["ad875024", "183cbc01", "b7fcfdda", "60262333"];

describe("replay determinism of the shipped level-01 through createSimFromLevel", () => {
  const run = runLevel(SEED);

  it("produces identical hashes at the probe ticks for the same seed", () => {
    expect(runLevel(SEED).hashes).toEqual(run.hashes);
  }, 60_000);

  it("hurts a unit left in the open by the first storm, 40 ticks at 1 damage", () => {
    expect(run.hp).toBe(80 - 40);
  });

  it("matches the pinned golden hashes", () => {
    expect(run.hashes).toEqual(NEW_GOLDEN);
  });

  it("reproduces the pre-#224 golden hashes when the level declares no starting units", () => {
    expect(runLevel(SEED, { withStartingUnits: false }).hashes).toEqual(PRE_STARTING_UNITS_GOLDEN);
  }, 60_000);
});
