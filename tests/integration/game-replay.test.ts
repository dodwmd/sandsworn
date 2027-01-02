import { describe, expect, it } from "vitest";
import { buildGameSim, gameScript, runGame } from "./support/gameReplayScenario";

const SEED = 42;

describe("replay determinism through installGameSystems", () => {
  it("exercises vibration, a hunting wyrm, a warning, a devour and the wyrm submerging", () => {
    const { eventTicks, sim } = runGame(buildGameSim(SEED), gameScript);
    expect(sim.world.vibration.cells.some((cell) => cell > 0)).toBe(true);
    expect(eventTicks.wyrmWarning).toEqual([0]);
    expect(eventTicks.unitDevoured).toEqual([51]);
    expect(sim.world.store.isAlive(3)).toBe(false);
    expect(sim.world.submerged).toHaveLength(1);
  });
});
