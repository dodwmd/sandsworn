import { afterEach, describe, expect, it, vi } from "vitest";
import { SpatialHash } from "../../src/sim/spatial";
import { buildSkirmish } from "../perf/combatScenario";
import { combatRig, withWeapon } from "./support/combatFixture";

const POPULATION = 300;
const TICKS = 6;

interface QueryStats {
  readonly queries: number;
  readonly candidates: number;
}

function measureQueries(): QueryStats {
  const real = SpatialHash.prototype.query;
  let queries = 0;
  let candidates = 0;
  vi.spyOn(SpatialHash.prototype, "query").mockImplementation(function (
    this: SpatialHash,
    ...args: Parameters<SpatialHash["query"]>
  ) {
    const found = real.apply(this, args);
    queries++;
    candidates += found.length;
    return found;
  });
  const sim = buildSkirmish();
  for (let tick = 0; tick < TICKS; tick++) sim.step();
  return { queries, candidates };
}

describe("combat target search", () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("queries the spatial hash once per firing shooter", () => {
    const { queries } = measureQueries();
    expect(queries).toBeGreaterThan(0);
    expect(queries).toBeLessThanOrEqual(POPULATION * TICKS);
  });

  it("looks at a small fraction of the population for each query", () => {
    const { queries, candidates } = measureQueries();
    expect(candidates / queries).toBeLessThan(POPULATION / 20);
  });

  it("does not carry entries from one tick into the next", () => {
    const real = SpatialHash.prototype.query;
    const sizes: number[] = [];
    vi.spyOn(SpatialHash.prototype, "query").mockImplementation(function (
      this: SpatialHash,
      ...args: Parameters<SpatialHash["query"]>
    ) {
      const found = real.apply(this, args);
      sizes.push(found.length);
      return found;
    });
    const rig = combatRig(withWeapon("infantry", { cooldown: 1 }));
    rig.spawn("infantry", 0, 5, 5);
    const target = rig.spawn("harvester", 1, 7, 5);
    rig.sim.world.store.hp[target] = 1_000_000;
    rig.run(5);
    expect(sizes).toEqual([1, 1, 1, 1, 1]);
  });
});
