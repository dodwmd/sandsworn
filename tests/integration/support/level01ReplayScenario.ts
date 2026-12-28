import type { LevelDef } from "../../../src/data/schema";
import { rawGameContent } from "../../../src/data/content";
import { loadGameData } from "../../../src/data/loader";
import { createDefLookup } from "../../../src/sim/defs";
import { atTicks, type TickHashes } from "../../golden/golden";
import { hashWorld } from "../../../src/sim/hash";
import { createSimFromLevel } from "../../../src/worker/simFactory";
import {
  requireLevel,
  spawnShipped,
  beforeStartingBases,
  withoutWyrms,
} from "../../unit/support/shippedData";

const PROBE_TICKS: readonly number[] = [0, 99, 4399, 4699];
const LEVEL_TICKS = 4700;
const OPEN_GROUND = { x: 40, y: 40 };

const data = loadGameData(rawGameContent);
const defs = createDefLookup(data);

const NO_STARTING_UNITS = { player: [], enemy: [] };

interface Variant {
  readonly wyrms?: boolean;
  readonly startingUnits?: boolean;
  readonly startingStructures?: boolean;
  readonly ticks?: number;
}

function variantLevel({
  wyrms = true,
  startingUnits = true,
  startingStructures = true,
}: Variant): LevelDef {
  const shipped = requireLevel(data, "level-01");
  const withWyrms = wyrms ? shipped : withoutWyrms(shipped);
  const withUnits = startingUnits ? withWyrms : { ...withWyrms, startingUnits: NO_STARTING_UNITS };
  return startingStructures ? withUnits : beforeStartingBases(withUnits);
}

export function runLevel(seed: number, variant: Variant = {}): { hashes: string[]; hp: number } {
  const ticks = variant.ticks ?? LEVEL_TICKS;
  const level = variantLevel(variant);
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

export function probedHashes(hashes: readonly string[]): TickHashes {
  return atTicks(PROBE_TICKS.slice(0, hashes.length), hashes);
}
