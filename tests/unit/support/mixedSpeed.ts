import factions from "../../../src/data/factions.json";
import levels from "../../../src/data/levels/level-01.json";
import { loadGameData } from "../../../src/data/loader";
import story from "../../../src/data/story/level-01.json";
import structures from "../../../src/data/structures.json";
import units from "../../../src/data/units.json";
import { createDefLookup } from "../../../src/sim/defs";
import { fromInt } from "../../../src/sim/fixed";
import { installMovement } from "../../../src/sim/movement";
import { Sim } from "../../../src/sim/tick";
import { defSpeedTable } from "../../../src/sim/unitSpeeds";
import { createWorld, spawnEntity, type Player } from "../../../src/sim/world";
import { NO_FLIERS } from "./noFliers";

const tables = loadGameData({ factions, structures, units, levels: [levels], story });
const lookup = createDefLookup(tables);
const SPEEDS = defSpeedTable(tables, lookup);
const UNIT_KIND = 1;
const UNIT_HP = 10;

export const SLOW_DEF = lookup.unit("infantry")?.index ?? -1;
export const SLOW_SPEED = SPEEDS[lookup.unit("infantry")?.index ?? -1];
export const FAST_DEF = lookup.unit("scout-buggy")?.index ?? -1;

const players: Player[] = [
  { id: 0, factionId: "a", supplies: 0, powerProduced: 0, powerUsed: 0, isAI: false },
  { id: 1, factionId: "b", supplies: 0, powerProduced: 0, powerUsed: 0, isAI: true },
];

export function mixedSpeedSim(size: number): Sim {
  const sim = new Sim(createWorld({ width: size, height: size, seed: 3, players }));
  installMovement(sim, SPEEDS, [], NO_FLIERS);
  return sim;
}

export function spawnUnit(sim: Sim, def: number, x: number, y: number): number {
  return spawnEntity(sim.world, {
    def,
    kind: UNIT_KIND,
    owner: 0,
    x: fromInt(x),
    y: fromInt(y),
    hp: UNIT_HP,
  });
}

export function seededRandom(seed: number): () => number {
  let state = seed >>> 0;
  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = state;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function sharedTile(sim: Sim, ids: readonly number[]): number[] | null {
  const { x, y } = sim.world.store;
  const seen = new Map<string, number>();
  for (const id of ids) {
    const key = `${String(x[id])},${String(y[id])}`;
    const other = seen.get(key);
    if (other !== undefined) return [other, id];
    seen.set(key, id);
  }
  return null;
}
