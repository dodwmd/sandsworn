import { describe, expect, it } from "vitest";
import { Outcome } from "../../src/sim/battle";
import { expectGolden, type TickHashes } from "../golden/golden";
import { IDLE_CHECKPOINTS, WIN_CHECKPOINTS, type Checkpoint } from "./support/level01Checkpoints";
import { advanceTo, countsOf, hashOf, startRun, type Run } from "./support/level01Run";
import { DEFEAT_TICK, SEED, TICK_BUDGET, WIN_SCRIPT, WIN_TICK } from "./support/level01Script";

const HUMAN = 0;

function playPhases(run: Run, checkpoints: readonly Checkpoint[]): TickHashes {
  const hashes: TickHashes = {};
  for (const { tick, ...expected } of checkpoints) {
    it(`reaches tick ${tick} with the expected bases and armies`, () => {
      advanceTo(run, tick);
      hashes[String(run.sim.world.tick)] = hashOf(run);
      expect(countsOf(run)).toEqual(expected);
      expect(run.rejections).toEqual([]);
    });
  }
  return hashes;
}

function describeScriptedWin(title: string, addHashCheck: (hashes: TickHashes) => void): void {
  describe(title, () => {
    const run = startRun(WIN_SCRIPT, SEED);
    const hashes = playPhases(run, WIN_CHECKPOINTS);

    it("wins by destroying every enemy structure, within the forty minute budget", () => {
      expect(run.sim.world.battle.outcome).toBe(Outcome.Victory);
      expect(run.verdicts).toEqual([{ type: "victory", player: HUMAN }]);
      expect(run.endedAt).toBe(WIN_TICK);
      expect(WIN_TICK).toBeLessThanOrEqual(TICK_BUDGET);
    });

    it("has every scripted command accepted by the sim", () => {
      expect(run.rejections).toEqual([]);
      expect(run.sim.log).toEqual([...WIN_SCRIPT]);
    });

    addHashCheck(hashes);
  });
}

const firstRunHashes: TickHashes[] = [];

describeScriptedWin("level-01 with the scripted player against the enemy AI", (hashes) => {
  it("matches the pinned golden hashes", () => {
    firstRunHashes.push(hashes);
    expectGolden("level01.scripted-win", hashes);
  });
});

describeScriptedWin("level-01 with the same seed played again", (hashes) => {
  it("repeats the first run hash for hash", () => {
    expect(hashes).toEqual(firstRunHashes[0]);
  });
});

describe("level-01 with a player who gives no orders", () => {
  const run = startRun([], SEED);
  const hashes = playPhases(run, IDLE_CHECKPOINTS);

  it("loses once the enemy AI has destroyed every structure", () => {
    expect(run.sim.world.battle.outcome).toBe(Outcome.Defeat);
    expect(run.verdicts).toEqual([{ type: "defeat", player: HUMAN }]);
    expect(run.endedAt).toBe(DEFEAT_TICK);
    expect(run.sim.log).toEqual([]);
  });

  it("matches the pinned golden hashes", () => {
    expectGolden("level01.idle-defeat", hashes);
  });
});
