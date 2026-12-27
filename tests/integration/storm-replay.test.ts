import { describe, expect, it } from "vitest";
import { runStorm, STORM_DAMAGE } from "./support/stormReplayScenario";

const SEED = 42;
const probe = (): number[] => [0, 15, 17, 31, 59];

describe("replay determinism with a storm through installGameSystems", () => {
  it("produces identical per-tick hashes for the same seed", () => {
    expect(runStorm(SEED).hashes).toEqual(runStorm(SEED).hashes);
  });

  it("kills the exposed unit on the second tick the front covers it", () => {
    const { eventTicks, sim, units } = runStorm(SEED);
    expect(eventTicks.unitDied).toEqual([17]);
    expect(sim.world.store.alive()).not.toContain(units.doomed);
  });

  it("hurts the open unit for the three ticks the band crosses it, and spares rock and shelter", () => {
    const { sim, units } = runStorm(SEED);
    const { hp } = sim.world.store;
    expect(hp[units.open]).toBe(100 - 3 * STORM_DAMAGE);
    expect(hp[units.onRock]).toBe(100);
    expect(hp[units.nearStructure]).toBe(100);
  });

  it("matches the pinned golden hashes", () => {
    const { hashes } = runStorm(SEED);
    expect(probe().map((tick) => hashes[tick])).toEqual([
      "f4db0c85",
      "edc1f93c",
      "f8cbb5e9",
      "f96e7159",
      "b8afac12",
    ]);
  });
});
