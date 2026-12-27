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

function windowGains(sim: Sim, windows: number): number[] {
  const gains: number[] = [];
  for (let window = 0; window < windows; window++) {
    const before = sim.world.players[0].supplies;
    for (let tick = 0; tick < WINDOW; tick++) sim.step();
    gains.push(sim.world.players[0].supplies - before);
  }
  return gains;
}

describe("a crowd on a field five tiles from the refinery", () => {
  it.each([
    [16, 80, 5],
    [20, 250, 4],
    [30, 80, 5],
  ])(
    "%i harvesters at speed %i earn in every one of %i windows of 500 ticks",
    (count, speed, windows) => {
      const gains = windowGains(nearFieldCrowd(count, speed), windows);
      expect(gains.filter((gain) => gain <= 0)).toEqual([]);
    },
  );
});
