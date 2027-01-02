import { describe, expect, it } from "vitest";
import { buildGameSim, GAME_SEED, gameScript, runGame } from "./support/gameReplayScenario";


describe("replay determinism through installGameSystems", () => {
  it("exercises vibration, a hunting wyrm, a warning, a devour and the wyrm submerging", () => {
    const { eventTicks, sim } = runGame(buildGameSim(GAME_SEED), gameScript);
    expect(sim.world.vibration.cells.some((cell) => cell > 0)).toBe(true);
    expect(eventTicks.wyrmWarning).toEqual([0]);
    expect(eventTicks.unitDevoured).toEqual([51]);
    expect(sim.world.store.isAlive(3)).toBe(false);
    expect(sim.world.submerged).toHaveLength(1);
  });
});
