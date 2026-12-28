import { afterEach, describe, expect, it, vi } from "vitest";
import { SpatialHash } from "../../src/sim/spatial";
import { buildSkirmish } from "../perf/combatScenario";
import { combatRig, withWeapon } from "./support/combatFixture";

const POPULATION = 300;
const TICKS = 6;

function spyOnQueries(): () => number[] {
  const spy = vi.spyOn(SpatialHash.prototype, "query");
  return () => spy.mock.results.map((result) => (result.value as number[]).length);
}

describe("combat target search", () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("queries the spatial hash once per firing shooter", () => {
    const sizes = spyOnQueries();
    const sim = buildSkirmish();
    for (let tick = 0; tick < TICKS; tick++) sim.step();
    expect(sizes().length).toBeGreaterThan(0);
    expect(sizes().length).toBeLessThanOrEqual(POPULATION * TICKS);
  });

  it("looks at a small fraction of the population for each query", () => {
    const sizes = spyOnQueries();
    const sim = buildSkirmish();
    for (let tick = 0; tick < TICKS; tick++) sim.step();
    const found = sizes();
    const total = found.reduce((sum, size) => sum + size, 0);
    expect(total / found.length).toBeLessThan(POPULATION / 20);
  });

  it("does not carry entries from one tick into the next", () => {
    const sizes = spyOnQueries();
    const rig = combatRig(withWeapon("infantry", { cooldown: 1 }));
    rig.spawn("infantry", 0, 5, 5);
    const target = rig.spawn("harvester", 1, 7, 5);
    rig.sim.world.store.hp[target] = 1_000_000;
    rig.run(5);
    expect(sizes()).toEqual([1, 1, 1, 1, 1]);
  });
});
