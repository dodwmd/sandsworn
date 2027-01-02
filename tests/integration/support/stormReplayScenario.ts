import { rawGameContent } from "../../../src/data/content";
import { loadGameData } from "../../../src/data/loader";
import type { StormDef } from "../../../src/data/schema";
import { createDefLookup } from "../../../src/sim/defs";
import { installGameSystems } from "../../../src/sim/gameSystems";
import { hashWorld } from "../../../src/sim/hash";
import { Sim } from "../../../src/sim/tick";
import type { Terrain } from "../../../src/sim/terrain";
import { createWorld, type Player, type World } from "../../../src/sim/world";
import { requireLevel, spawnShipped, withStorms } from "../../unit/support/shippedData";
import { footprintRect } from "../../unit/support/yardFixture";

export const STORM_TICKS = 60;
export const STORM_SEED = 42;
export const STORM_DAMAGE = 5;
const STORM_START = 10;
const SIZE = 32;
const ROCK = { x: 12, y: 6 };

const data = loadGameData(rawGameContent);
const defs = createDefLookup(data);

const players: Player[] = [
  { id: 0, factionId: "meridian", supplies: 100, powerProduced: 0, powerUsed: 0, isAI: false },
];

const eastwardStorm: StormDef = {
  warnTicks: 4,
  startTick: STORM_START,
  durationTicks: 40,
  dir: 0,
  speed: 1000,
  width: 3,
  damage: STORM_DAMAGE,
};

interface StormUnits {
  readonly doomed: number;
  readonly open: number;
  readonly onRock: number;
  readonly nearStructure: number;
}

export interface StormRun {
  readonly sim: Sim;
  readonly units: StormUnits;
  readonly hashes: string[];
  readonly eventTicks: Record<string, number[]>;
}

function stormWorld(seed: number): World {
  const tiles = new Array<Terrain>(SIZE * SIZE).fill("sand");
  tiles[ROCK.y * SIZE + ROCK.x] = "rock";
  return createWorld({ width: SIZE, height: SIZE, seed, players, tiles });
}

function buildStormSim(seed: number): { sim: Sim; units: StormUnits } {
  const sim = new Sim(stormWorld(seed));
  installGameSystems(sim, data, withStorms(requireLevel(data, "level-01"), [eastwardStorm]));
  const power = footprintRect("power", 2, 8);
  spawnShipped(sim, defs, "power", { owner: 0, x: power.x, y: power.y });
  const beside = { x: power.x + power.w, y: power.y };
  const place = (x: number, y: number, hp: number): number => {
    const id = spawnShipped(sim, defs, "infantry", { owner: 0, x, y });
    sim.world.store.hp[id] = hp;
    return id;
  };
  const units = {
    doomed: place(6, 4, 2 * STORM_DAMAGE),
    open: place(20, 4, 100),
    onRock: place(ROCK.x, ROCK.y, 100),
    nearStructure: place(beside.x, beside.y, 100),
  };
  return { sim, units };
}

export function runStorm(seed: number): StormRun {
  const { sim, units } = buildStormSim(seed);
  const hashes: string[] = [];
  const eventTicks: Record<string, number[]> = {};
  for (let tick = 0; tick < STORM_TICKS; tick++) {
    for (const { type } of sim.step()) eventTicks[type] = [...(eventTicks[type] ?? []), tick];
    hashes.push(hashWorld(sim.world));
  }
  return { sim, units, hashes, eventTicks };
}
