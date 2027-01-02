import { describe, expect, it } from "vitest";
import { Outcome } from "../../src/sim/battle";
import { expectGolden, type TickHashes } from "../golden/golden";
import { MILESTONES, REPEAT_UNTIL, WIN_PHASES } from "./support/level01Checkpoints";
import { advanceTo, countsOf, hashOf, startRun, type Run } from "./support/level01Run";
import { SEED, TICK_BUDGET, WIN_SCRIPT } from "./support/level01Script";

const HUMAN = 0;

function expectMilestone(run: Run, tick: number): void {
  const milestone = MILESTONES[tick];
  if (milestone === undefined) return;
  const counts = countsOf(run);
  expect(counts.structures).toEqual(milestone.structures);
  for (const [unit, minimum] of Object.entries(milestone.minimumUnits)) {
    expect(counts.units[unit] ?? 0).toBeGreaterThanOrEqual(minimum);
  }
}

function playPhases(run: Run, phases: readonly number[]): TickHashes {
  const hashes: TickHashes = {};
  for (const tick of phases) {
    it(`reaches tick ${tick} or the verdict with no rejected command`, () => {
      advanceTo(run, tick);
      hashes[String(run.sim.world.tick)] = hashOf(run);
      expect(run.rejections).toEqual([]);
      expectMilestone(run, tick);
    });
  }
  return hashes;
}

function upTo(hashes: TickHashes, tick: number): TickHashes {
  return Object.fromEntries(Object.entries(hashes).filter(([key]) => Number(key) <= tick));
}

describe("level-01 with the scripted player against the enemy AI", () => {
  const run = startRun(WIN_SCRIPT, SEED);
  const hashes = playPhases(run, WIN_PHASES);

  it("wins by destroying every enemy structure within the forty minute budget", () => {
    expect(run.sim.world.battle.outcome).toBe(Outcome.Victory);
    expect(run.verdicts).toEqual([{ type: "victory", player: HUMAN }]);
    expect(run.endedAt).toBeDefined();
    expect(run.endedAt).toBeLessThanOrEqual(TICK_BUDGET);
    expect(countsOf(run).enemyStructures).toBe(0);
  });

  it("has every scripted command accepted by the sim", () => {
    expect(run.rejections).toEqual([]);
    expect(run.sim.log).toHaveLength(WIN_SCRIPT.length);
  });

  it("matches the pinned golden hashes", () => {
    expectGolden("level01.scripted-win", hashes);
  });

  describe("played again with the same seed", () => {
    const again = startRun(WIN_SCRIPT, SEED);
    const againHashes = playPhases(
      again,
      WIN_PHASES.filter((tick) => tick <= REPEAT_UNTIL),
    );

    it("repeats the first run hash for hash", () => {
      expect(againHashes).toEqual(upTo(hashes, REPEAT_UNTIL));
    });
  });
});
