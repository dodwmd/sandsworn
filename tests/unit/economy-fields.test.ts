import { describe, expect, it } from "vitest";
import { HarvestState } from "../../src/sim/harvestState";
import type { Sim } from "../../src/sim/tick";
import {
  CREDITS_PER_UNIT,
  HARVESTER_DEF,
  REFINERY_DEF,
  TURRET_DEF,
  harvestCommand,
  makeEconomySim,
  runTicks,
  spawnAt,
  stateOf,
  suppliesOf,
} from "./helpers/economyFixture";

type Tile = readonly [number, number];

const START_SUPPLIES = 100;

describe("a harvester whose glint cell is unreachable tries another field", () => {
  const WALL: Tile[] = [
    [5, 4],
    [7, 4],
    [4, 6],
    [7, 6],
    [5, 7],
  ];

  it("mines the reachable field and leaves the walled one alone", () => {
    const sim = makeEconomySim({ harvesterSpeed: 200 });
    for (const tile of WALL) spawnAt(sim, TURRET_DEF, 0, tile);
    sim.world.grid.setGlint(6, 6, 500);
    sim.world.grid.setGlint(16, 6, 500);
    const harvester = spawnAt(sim, HARVESTER_DEF, 0, [2, 6]);
    sim.submit(harvestCommand([harvester], 6, 6), 0);
    runTicks(sim, 300);
    expect(sim.world.grid.glint(6, 6)).toBe(500);
    expect(sim.world.grid.glint(16, 6)).toBeLessThan(500);
  });
  const FAR_WALL: Tile[] = [
    [5, 14],
    [7, 14],
    [4, 16],
    [7, 16],
    [5, 17],
  ];

  function twoWalledFields(): { sim: Sim; harvester: number } {
    const sim = makeEconomySim({ harvesterSpeed: 200 });
    for (const tile of [...WALL, ...FAR_WALL]) spawnAt(sim, TURRET_DEF, 0, tile);
    sim.world.grid.setGlint(6, 6, 500);
    sim.world.grid.setGlint(6, 16, 500);
    const harvester = spawnAt(sim, HARVESTER_DEF, 0, [2, 10]);
    sim.submit(harvestCommand([harvester], 6, 6), 0);
    return { sim, harvester };
  }

  it("tries each unreachable field once and idles when none is left", () => {
    const { sim, harvester } = twoWalledFields();
    const targets: string[] = [];
    for (let tick = 0; tick < 1500; tick++) {
      sim.step();
      const { destX, destY } = sim.world.store;
      const target = `${destX[harvester]},${destY[harvester]}`;
      if (targets.at(-1) !== target) targets.push(target);
    }
    expect(targets).toEqual(["6,6", "6,16"]);
    expect(stateOf(sim, harvester)).toBe(HarvestState.Idle);
  });

  it("takes partial cargo home when the only field is unreachable", () => {
    const sim = makeEconomySim({ harvesterSpeed: 200 });
    for (const tile of WALL) spawnAt(sim, TURRET_DEF, 0, tile);
    spawnAt(sim, REFINERY_DEF, 0, [14, 10]);
    sim.world.grid.setGlint(6, 6, 500);
    const harvester = spawnAt(sim, HARVESTER_DEF, 0, [2, 6]);
    sim.world.store.cargo[harvester] = 5;
    sim.submit(harvestCommand([harvester], 6, 6), 0);
    runTicks(sim, 600);
    expect(suppliesOf(sim)).toBe(START_SUPPLIES + 5 * CREDITS_PER_UNIT);
  });
  it("idles without walking home when it carries nothing and the only field is unreachable", () => {
    const sim = makeEconomySim({ harvesterSpeed: 200 });
    for (const tile of WALL) spawnAt(sim, TURRET_DEF, 0, tile);
    spawnAt(sim, REFINERY_DEF, 0, [14, 10]);
    sim.world.grid.setGlint(6, 6, 500);
    const harvester = spawnAt(sim, HARVESTER_DEF, 0, [2, 6]);
    sim.submit(harvestCommand([harvester], 6, 6), 0);
    runTicks(sim, 600);
    expect(stateOf(sim, harvester)).toBe(HarvestState.Idle);
    expect(suppliesOf(sim)).toBe(START_SUPPLIES);
  });
});
