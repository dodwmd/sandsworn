import { describe, expect, it } from "vitest";
import { rawGameContent } from "../../src/data/content";
import { loadGameData } from "../../src/data/loader";
import type { LoggedCommand } from "../../src/sim/commands";
import { createDefLookup } from "../../src/sim/defs";
import { hashWorld } from "../../src/sim/hash";
import type { Sim } from "../../src/sim/tick";
import { createSimFromLevel } from "../../src/worker/simFactory";
import { expectGolden, probeHashes } from "../golden/golden";
import { requireLevel, spawnShipped, withoutWyrms } from "../unit/support/shippedData";

const data = loadGameData(rawGameContent);
const defs = createDefLookup(data);
const level = {
  ...withoutWyrms(requireLevel(data, "level-01")),
  startingUnits: { player: [], enemy: [] },
};
const TICKS = 120;
const REPAIR_ON = 10;
const REPAIR_OFF = 50;
const REPAIR_AGAIN = 70;
const LOST_HP = 400;

function play(): { sim: Sim; id: number; hp: number[]; hashes: string[] } {
  const sim = createSimFromLevel(
    { type: "init", level: level.id, factions: ["meridian", "tessarine"], seed: 7 },
    level,
  );
  const id = spawnShipped(sim, defs, "power", { owner: 0, x: 24, y: 70 });
  sim.world.store.hp[id] -= LOST_HP;
  const commands: LoggedCommand[] = [REPAIR_ON, REPAIR_OFF, REPAIR_AGAIN].map((tick) => ({
    tick,
    player: 0,
    command: { type: "repair", structureId: id },
  }));
  const hp: number[] = [];
  const hashes: string[] = [];
  for (let tick = 0; tick < TICKS; tick++) {
    for (const entry of commands.filter((candidate) => candidate.tick === tick)) {
      sim.submit(entry.command, entry.player);
    }
    sim.step();
    hp.push(sim.world.store.hp[id]);
    hashes.push(hashWorld(sim.world));
  }
  return { sim, id, hp, hashes };
}

describe("repairing a structure in a replay", () => {
  const first = play();

  it("gains hp only while repair is on", () => {
    const { hp } = first;
    expect(hp[REPAIR_ON - 1]).toBe(hp[0]);
    expect(hp[REPAIR_OFF - 1]).toBeGreaterThan(hp[REPAIR_ON - 1]);
    expect(hp[REPAIR_AGAIN - 1]).toBe(hp[REPAIR_OFF]);
    expect(hp[TICKS - 1]).toBeGreaterThan(hp[REPAIR_AGAIN - 1]);
  });

  it("replays to identical per-tick hashes", () => {
    expect(play().hashes).toEqual(first.hashes);
  });

  it("matches the pinned golden hashes", () => {
    const probes = [REPAIR_ON - 1, REPAIR_ON, REPAIR_OFF, REPAIR_AGAIN, TICKS - 1];
    expectGolden("repair.replay", probeHashes(first.hashes, probes));
  });
});
