import { describe, expect, it } from "vitest";
import { atTicks, expectGolden } from "../golden/golden";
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
    const { eventTicks, sim } = runGame(buildGameSim(SEED), gameScript);
    expect(sim.world.vibration.cells.some((cell) => cell > 0)).toBe(true);
    expect(eventTicks.wyrmWarning).toEqual([0]);
    expect(eventTicks.unitDevoured).toEqual([51]);
    expect(sim.world.store.state[3]).toBe(WyrmState.Hunt);
    expect(sim.world.store.cooldown[3]).toBeGreaterThan(0);
  });

  it("matches the pinned golden hashes", () => {
    const { hashes } = runGame(buildGameSim(SEED), gameScript);
    expectGolden(
      "game.replay",
      atTicks(
        probe(),
        probe().map((tick) => hashes[tick] ?? ""),
      ),
    );
  });
});
