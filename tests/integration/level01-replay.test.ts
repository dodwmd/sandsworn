import { describe, expect, it } from "vitest";
import { runLevel } from "./support/level01ReplayScenario";

const SEED = 42;

describe("replay determinism of the shipped level-01 through createSimFromLevel", () => {
  const run = runLevel(SEED);

  it("produces identical hashes at the probe ticks for the same seed", () => {
    expect(runLevel(SEED).hashes).toEqual(run.hashes);
  }, 60_000);

  it("hurts a unit left in the open by the first storm, 40 ticks at 1 damage", () => {
    expect(run.hp).toBe(80 - 40);
  });

  it("matches the pinned golden hashes", () => {
    expect(run.hashes).toEqual(["7f827f1c", "5fe81c19", "1b953bca", "df75acd3"]);
  });
});
