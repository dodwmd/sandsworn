import { describe, expect, it, vi } from "vitest";
import { expectGolden } from "../golden/golden";
import { probedHashes, runLevel } from "./support/level01ReplayScenario";

const SEED = 42;

vi.mock("../../src/data/rules.json", async (importOriginal) => {
  const original = await importOriginal<{ default: Record<string, unknown> }>();
  const relief = original.default.replacementHarvester as Record<string, unknown>;
  return {
    default: { ...original.default, replacementHarvester: { ...relief, intervalTicks: 72_000 } },
  };
});

describe("level-01 bare run with the replacement call never due", () => {
  const run = runLevel(SEED, { wyrms: false, startingUnits: false, startingStructures: false });

  it("keeps the hashes pinned before the replacement harvester existed", () => {
    expectGolden("control.level01.bare-before-relief", probedHashes(run.hashes));
  });
});
