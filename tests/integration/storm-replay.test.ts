import { describe, expect, it } from "vitest";
import { runStorm, STORM_DAMAGE, STORM_SEED } from "./support/stormReplayScenario";


describe("replay determinism with a storm through installGameSystems", () => {
  it("kills the exposed unit on the second tick the front covers it", () => {
    const { eventTicks, sim, units } = runStorm(STORM_SEED);
    expect(eventTicks.unitDied).toEqual([17]);
    expect(sim.world.store.alive()).not.toContain(units.doomed);
  });

  it("hurts the open unit for the three ticks the band crosses it, and spares rock and shelter", () => {
    const { sim, units } = runStorm(STORM_SEED);
    const { hp } = sim.world.store;
    expect(hp[units.open]).toBe(100 - 3 * STORM_DAMAGE);
    expect(hp[units.onRock]).toBe(100);
    expect(hp[units.nearStructure]).toBe(100);
  });
});
