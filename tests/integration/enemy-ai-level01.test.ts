import { describe, expect, it } from "vitest";
import { rawGameContent } from "../../src/data/content";
import { loadGameData } from "../../src/data/loader";
import type { LoggedCommand } from "../../src/sim/commands";
import { EntityKind } from "../../src/sim/defs";
import { toInt } from "../../src/sim/fixed";
import { hashWorld } from "../../src/sim/hash";
import { createSimFromInit } from "../../src/worker/simFactory";
import { requireLevel } from "../unit/support/shippedData";

const RUN_TICKS = 2200;
const SEED = 5;
const ENEMY = 1;
const HUMAN = 0;
const level = requireLevel(loadGameData(rawGameContent), "level-01");
const [humanSlab, enemySlab] = level.startingSlabs;

function inside(slab: typeof enemySlab, x: number, y: number): boolean {
  return x >= slab.x && x < slab.x + slab.w && y >= slab.y && y < slab.y + slab.h;
}

function play(factions: string[], humanLog: readonly LoggedCommand[] = []) {
  const sim = createSimFromInit({ type: "init", level: "level-01", factions, seed: SEED });
  const hashes: string[] = [];
  for (let tick = 0; tick < RUN_TICKS; tick++) {
    for (const entry of humanLog.filter((candidate) => candidate.tick === sim.world.tick)) {
      sim.submit(entry.command, entry.player);
    }
    sim.step();
    hashes.push(hashWorld(sim.world));
  }
  return { sim, hashes };
}

function structuresOwnedBy(sim: ReturnType<typeof play>["sim"], owner: number) {
  const { store } = sim.world;
  return [...store.alive()]
    .filter((id) => store.owner[id] === owner && store.kind[id] === EntityKind.structure)
    .map((id) => ({ x: toInt(store.x[id]), y: toInt(store.y[id]) }));
}

describe.each([
  ["meridian", "tessarine"],
  ["tessarine", "meridian"],
])("level-01 with a %s player against a %s enemy", (...factions) => {
  const { sim } = play(factions);

  it("places only on the enemy's own starting slab", () => {
    const placed = sim.generatedLog.filter((entry) => entry.command.type === "placeStructure");
    expect(placed.length).toBeGreaterThanOrEqual(3);
    for (const { command } of placed) {
      if (command.type !== "placeStructure") continue;
      expect(inside(enemySlab, command.x, command.y)).toBe(true);
    }
  });

  it("builds nothing on the human's slab", () => {
    expect(structuresOwnedBy(sim, ENEMY).every(({ x, y }) => inside(enemySlab, x, y))).toBe(true);
    expect(structuresOwnedBy(sim, HUMAN)).toEqual([
      { x: level.playerStart.x, y: level.playerStart.y },
    ]);
    expect(inside(humanSlab, level.playerStart.x, level.playerStart.y)).toBe(true);
  });
});
