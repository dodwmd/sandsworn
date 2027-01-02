import { describe, expect, it } from "vitest";
import { Outcome } from "../../src/sim/battle";
import { BATTLE_SEED, runBattle } from "./support/battleReplayScenario";

const SHOTS_FIRED = 107;

describe("battle replay through installGameSystems", () => {
  it("kills and ends the battle at pinned ticks", () => {
    const { eventTicks } = runBattle(BATTLE_SEED);
    expect(eventTicks).toEqual({
      assetAttacked: [0, 0, 0, 0, 0, 0, 36, 100, 120, 180, 200, 270, 300, 360, 400],
      unitDied: [24, 60, 240, 330],
      structureDestroyed: [72, 150, 450],
      victory: [450],
    });
  });

  it("announces every shot with distinct tiles for shooter and target", () => {
    const shots = runBattle(BATTLE_SEED).events.filter((event) => event.type === "unitFired");
    expect(shots).toHaveLength(SHOTS_FIRED);
    for (const shot of shots) {
      expect([shot.x, shot.y]).not.toEqual([shot.targetX, shot.targetY]);
    }
  });

  it("ends in victory for the human player and stays terminal", () => {
    const { sim, events } = runBattle(BATTLE_SEED);
    expect(sim.world.battle.outcome).toBe(Outcome.Victory);
    expect(events.filter((event) => event.type === "victory")).toEqual([
      { type: "victory", player: 0 },
    ]);
  });
});
