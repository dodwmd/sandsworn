import { rawGameContent } from "../../src/data/content";
import { loadGameData } from "../../src/data/loader";
import { createDefLookup } from "../../src/sim/defs";
import type { Sim } from "../../src/sim/tick";
import { createSimFromLevel } from "../../src/worker/simFactory";
import { requireLevel, spawnShipped, withoutWyrms } from "../unit/support/shippedData";

const data = loadGameData(rawGameContent);
const defs = createDefLookup(data);
const COLUMNS = 20;
const ORIGIN = { x: 12, y: 60 };

export function buildIdleHarvesters(count: number): Sim {
  const shipped = withoutWyrms(requireLevel(data, "level-01"));
  const level = { ...shipped, startingUnits: { player: [], enemy: [] } };
  const sim = createSimFromLevel(
    { type: "init", level: level.id, factions: ["meridian", "tessarine"], seed: 1 },
    level,
  );
  sim.world.grid.glints.fill(0);
  for (let i = 0; i < count; i++) {
    const at = { x: ORIGIN.x + (i % COLUMNS), y: ORIGIN.y + Math.floor(i / COLUMNS) };
    spawnShipped(sim, defs, "harvester", { owner: 0, ...at });
  }
  return sim;
}
