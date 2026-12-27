import { describe, expect, it } from "vitest";
import { Outcome } from "../../src/sim/battle";
import { BATTLE_TICKS, runBattle } from "./support/battleReplayScenario";

const SEED = 11;
const PROBES = [0, 30, 60, 100, 150, 200, 300, BATTLE_TICKS - 1];

describe("battle replay through installGameSystems", () => {
  it("produces identical per-tick hashes for the same seed and commands", () => {
    expect(runBattle(SEED).hashes).toEqual(runBattle(SEED).hashes);
  });

  it("kills and ends the battle at pinned ticks", () => {
    const { eventTicks } = runBattle(SEED);
    expect(eventTicks).toEqual({
      unitDied: [24, 60, 240, 330],
      structureDestroyed: [72, 150, 450],
      victory: [450],
    });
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
    expect(PROBES.map((tick) => hashes[tick])).toEqual([
      "1b0033d0",
      "9b78589d",
      "82308cab",
      "1c2c34d9",
      "861d7f7c",
      "fb5c23ea",
      "c0bad94d",
      "382f7bf6",
    ]);
  });
});
