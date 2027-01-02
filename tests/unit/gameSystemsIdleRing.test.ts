import { describe, expect, it } from "vitest";
import { rawGameContent } from "../../src/data/content";
import { loadGameData } from "../../src/data/loader";
import { createDefLookup } from "../../src/sim/defs";
import { createSimFromLevel } from "../../src/worker/simFactory";
import { requireLevel, spawnShipped, withoutWyrms } from "./support/shippedData";

const data = loadGameData(rawGameContent);
const defs = createDefLookup(data);
const level = {
  ...withoutWyrms(requireLevel(data, "level-01")),
  startingUnits: { player: [], enemy: [] },
};
const NEAR = { x: 30, y: 72 };
const FAR = { x: 30, y: 50 };
const START = { x: 24, y: 73 };
const RING_RADIUS = 2;

describe("the shipped game systems let a harvester pass idle friends", () => {
  it("chooses a field ringed by idle friendly infantry over a far open field", () => {
    const sim = createSimFromLevel(
      { type: "init", level: level.id, factions: ["meridian", "tessarine"], seed: 42 },
      level,
    );
    sim.world.grid.glints.fill(0);
    sim.world.grid.setGlint(NEAR.x, NEAR.y, 500);
    sim.world.grid.setGlint(FAR.x, FAR.y, 500);
    for (let dy = -RING_RADIUS; dy <= RING_RADIUS; dy++) {
      for (let dx = -RING_RADIUS; dx <= RING_RADIUS; dx++) {
        if (Math.max(Math.abs(dx), Math.abs(dy)) !== RING_RADIUS) continue;
        spawnShipped(sim, defs, "infantry", { owner: 0, x: NEAR.x + dx, y: NEAR.y + dy });
      }
    }
    const harvester = spawnShipped(sim, defs, "harvester", { owner: 0, ...START });
    sim.submit({ type: "harvest", unitIds: [harvester], x: START.x, y: START.y }, 0);
    sim.step();
    const { destX, destY } = sim.world.store;
    expect([destX[harvester], destY[harvester]]).toEqual([NEAR.x, NEAR.y]);
  });
});
