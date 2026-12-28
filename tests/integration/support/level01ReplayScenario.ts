import { rawGameContent } from "../../../src/data/content";
import { loadGameData } from "../../../src/data/loader";
import { createDefLookup } from "../../../src/sim/defs";
import { hashWorld } from "../../../src/sim/hash";
import { createSimFromLevel } from "../../../src/worker/simFactory";
import { requireLevel, spawnShipped, withoutWyrms } from "../../unit/support/shippedData";

const PROBE_TICKS: readonly number[] = [0, 99, 4399, 4699];
const LEVEL_TICKS = 4700;
const OPEN_GROUND = { x: 40, y: 40 };

const data = loadGameData(rawGameContent);
const defs = createDefLookup(data);

export function runLevel(
  seed: number,
  withWyrms = true,
  ticks = LEVEL_TICKS,
): { hashes: string[]; hp: number } {
  const shipped = requireLevel(data, "level-01");
  const level = withWyrms ? shipped : withoutWyrms(shipped);
  const sim = createSimFromLevel(
    { type: "init", level: level.id, factions: ["meridian", "tessarine"], seed },
    level,
  );
  const walker = spawnShipped(sim, defs, "infantry", { owner: 0, ...OPEN_GROUND });
  const hashes: string[] = [];
  for (let tick = 0; tick < ticks; tick++) {
    sim.step();
    if (PROBE_TICKS.includes(tick)) hashes.push(hashWorld(sim.world));
  }
  return { hashes, hp: sim.world.store.hp[walker] };
}
