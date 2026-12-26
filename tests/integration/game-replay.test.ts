import { describe, expect, it } from "vitest";
import { WyrmState } from "../../src/sim/wyrmMove";
import { buildGameSim, GAME_TICKS, gameScript, runGame } from "./support/gameReplayScenario";

const SEED = 42;
const probe = (): number[] => [0, 9, 19, 29, GAME_TICKS - 1];

describe("replay determinism through installGameSystems", () => {
  it("produces identical per-tick hashes for the same seed and commands", () => {
    expect(runGame(buildGameSim(SEED), gameScript).hashes).toEqual(
      runGame(buildGameSim(SEED), gameScript).hashes,
    );
  });

  it("exercises vibration, a hunting wyrm, a warning and a devour", () => {
    const { events, sim } = runGame(buildGameSim(SEED), gameScript);
    expect(sim.world.vibration.cells.some((cell) => cell > 0)).toBe(true);
    expect(events.map((event) => event.type)).toContain("wyrmWarning");
    expect(events.map((event) => event.type)).toContain("unitDevoured");
    expect(sim.world.store.state[3]).not.toBe(WyrmState.Idle);
    expect(sim.world.store.cooldown[3]).toBeGreaterThan(0);
  });

  it("matches the pinned golden hashes", () => {
    const { hashes } = runGame(buildGameSim(SEED), gameScript);
    expect(probe().map((tick) => hashes[tick])).toEqual([
      "b5a20f10",
      "529fa46e",
      "d4103b44",
      "d812a695",
      "dfbf8e68",
    ]);
  });
});
