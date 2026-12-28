import { describe, expect, it } from "vitest";
import { hashWorld } from "../../src/sim/hash";
import type { Sim } from "../../src/sim/tick";
import {
  HARVESTER_DEF,
  REFINERY_DEF,
  digest,
  harvestCommand,
  makeEconomySim,
  runTicks,
  spawnAt,
} from "./helpers/economyFixture";

function buildScenario(): Sim {
  const sim = makeEconomySim();
  sim.world.grid.setGlint(6, 2, 90);
  sim.world.grid.setGlint(7, 3, 70);
  sim.world.grid.setGlint(12, 14, 200);
  spawnAt(sim, REFINERY_DEF, 0, [10, 2]);
  spawnAt(sim, REFINERY_DEF, 1, [16, 16]);
  return sim;
}

function playScript(sim: Sim): void {
  const first = spawnAt(sim, HARVESTER_DEF, 0, [2, 2]);
  const second = spawnAt(sim, HARVESTER_DEF, 0, [3, 5]);
  const rival = spawnAt(sim, HARVESTER_DEF, 1, [18, 18]);
  sim.submit(harvestCommand([first, second], 6, 2), 0);
  runTicks(sim, 25);
  sim.submit(harvestCommand([rival], 12, 14), 1);
  runTicks(sim, 400);
}

describe("economy determinism", () => {
  it("produces the same final state from the same script", () => {
    const a = buildScenario();
    const b = buildScenario();
    playScript(a);
    playScript(b);
    expect(digest(a)).toBe(digest(b));
    expect(hashWorld(b.world)).toBe(hashWorld(a.world));
    expect(a.world.players[0].supplies).toBeGreaterThan(100);
    expect(a.world.players[1].supplies).toBeGreaterThan(50);
  });

  it("replays the recorded command log to the same state", () => {
    const original = buildScenario();
    playScript(original);
    const log = original.log;
    expect(log.map((entry) => entry.tick)).toEqual([0, 25]);
    const replayed = buildScenario();
    playLogged(replayed, log);
    expect(digest(replayed)).toBe(digest(original));
    expect(hashWorld(replayed.world)).toBe(hashWorld(original.world));
  });
});

function playLogged(sim: Sim, log: Sim["log"]): void {
  spawnAt(sim, HARVESTER_DEF, 0, [2, 2]);
  spawnAt(sim, HARVESTER_DEF, 0, [3, 5]);
  spawnAt(sim, HARVESTER_DEF, 1, [18, 18]);
  for (let tick = 0; tick < 425; tick++) {
    for (const entry of log) if (entry.tick === tick) sim.submit(entry.command, entry.player);
    sim.step();
  }
}
