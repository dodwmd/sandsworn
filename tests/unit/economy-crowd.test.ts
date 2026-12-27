import { describe, expect, it } from "vitest";
import {
  HARVESTER_DEF,
  REFINERY_DEF,
  harvestCommand,
  makeEconomySim,
  spawnAt,
} from "./helpers/economyFixture";
import type { Sim } from "../../src/sim/tick";

const WINDOW = 500;
const WINDOWS = 6;

function nearFieldCrowd(count: number, speed: number): Sim {
  const sim = makeEconomySim({ harvesterSpeed: speed, size: 40 });
  spawnAt(sim, REFINERY_DEF, 0, [18, 18]);
  for (const [x, y] of [
    [10, 18],
    [11, 18],
    [10, 19],
    [11, 19],
  ] as const)
    sim.world.grid.setGlint(x, y, 100000);
  const ids = Array.from({ length: count }, (_, i) =>
    spawnAt(sim, HARVESTER_DEF, 0, [1 + (i % 19) * 2, 34 + Math.floor(i / 19) * 2]),
  );
  sim.submit(harvestCommand(ids, 10, 18), 0);
  return sim;
}

function windowGains(sim: Sim): number[] {
  const gains: number[] = [];
  for (let window = 0; window < WINDOWS; window++) {
    const before = sim.world.players[0].supplies;
    for (let tick = 0; tick < WINDOW; tick++) sim.step();
    gains.push(sim.world.players[0].supplies - before);
  }
  return gains;
}

describe("a crowd on a field five tiles from the refinery", () => {
  it.each([
    [16, 80],
    [20, 250],
    [30, 250],
    [30, 80],
  ])("%i harvesters at speed %i earn in every window of 500 ticks", (count, speed) => {
    const gains = windowGains(nearFieldCrowd(count, speed));
    expect(gains.filter((gain) => gain <= 0)).toEqual([]);
  });
});
