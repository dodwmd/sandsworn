import { describe, expect, it } from "vitest";
import { expectGolden, probeHashes } from "../golden/golden";
import { Outcome } from "../../src/sim/battle";
import { BATTLE_TICKS, runBattle } from "./support/battleReplayScenario";

const SEED = 11;
const SHOTS_FIRED = 95;
const PROBES = [0, 30, 60, 100, 150, 200, 300, BATTLE_TICKS - 1];

describe("battle replay through installGameSystems", () => {
  it("produces identical per-tick hashes for the same seed and commands", () => {
    expect(runBattle(SEED).hashes).toEqual(runBattle(SEED).hashes);
  });

  it("kills and ends the battle at pinned ticks", () => {
    const { eventTicks } = runBattle(SEED);
    expect(eventTicks).toEqual({
      assetAttacked: [0, 0, 0, 0, 0, 0, 36, 100, 107, 131, 140, 155, 163, 200, 240, 300],
      unitDied: [24, 60, 180, 210, 220],
      structureDestroyed: [72, 150, 300],
      victory: [300],
    });
  });

  it("announces every shot with distinct tiles for shooter and target", () => {
    const shots = runBattle(SEED).events.filter((event) => event.type === "unitFired");
    expect(shots).toHaveLength(SHOTS_FIRED);
    for (const shot of shots) {
      expect([shot.x, shot.y]).not.toEqual([shot.targetX, shot.targetY]);
    }
  });

  it("ends in victory for the human player and stays terminal", () => {
    const { sim, events } = runBattle(SEED);
    expect(sim.world.battle.outcome).toBe(Outcome.Victory);
    expect(events.filter((event) => event.type === "victory")).toEqual([
      { type: "victory", player: 0 },
    ]);
  });

  it("matches the pinned golden hashes", () => {
    const { hashes } = runBattle(SEED);
    expectGolden("battle.replay", probeHashes(hashes, PROBES));
  });
});
