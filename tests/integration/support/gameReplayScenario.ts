import { rawGameContent } from "../../../src/data/content";
import { loadGameData } from "../../../src/data/loader";
import type { LoggedCommand } from "../../../src/sim/commands";
import { createDefLookup } from "../../../src/sim/defs";
import { hashWorld } from "../../../src/sim/hash";
import { installGameSystems } from "../../../src/sim/gameSystems";
import { Sim } from "../../../src/sim/tick";
import { createWorld, type Player, type SimEvent } from "../../../src/sim/world";
import { requireLevel, spawnShipped } from "../../unit/support/shippedData";
import { withWarningRange } from "../../unit/support/warningScenario";

export const GAME_TICKS = 60;
export const GAME_SEED = 42;
const SIZE = 32;
const WILD = -1;
const WARNING_RANGE = 12_000;

const data = loadGameData(rawGameContent);
const defs = createDefLookup(data);

const players: Player[] = [
  { id: 0, factionId: "meridian", supplies: 100, powerProduced: 0, powerUsed: 0, isAI: false },
];

export const gameScript: LoggedCommand[] = [
  { tick: 0, player: 0, command: { type: "move", unitIds: [0, 1], x: 20, y: 6 } },
  { tick: 12, player: 0, command: { type: "move", unitIds: [1], x: 6, y: 20 } },
  { tick: 30, player: 0, command: { type: "stop", unitIds: [0] } },
];

export interface GameRun {
  readonly sim: Sim;
  readonly hashes: string[];
  readonly events: SimEvent[];
  readonly eventTicks: Record<string, number[]>;
}

export function buildGameSim(seed: number): Sim {
  const world = createWorld({ width: SIZE, height: SIZE, seed, players });
  const sim = new Sim(world);
  installGameSystems(sim, data, withWarningRange(requireLevel(data, "level-01"), WARNING_RANGE));
  spawnShipped(sim, defs, "infantry", { owner: 0, x: 3, y: 3 });
  spawnShipped(sim, defs, "infantry", { owner: 0, x: 4, y: 3 });
  spawnShipped(sim, defs, "power", { owner: 0, x: 2, y: 8 });
  spawnShipped(sim, defs, "sandwyrm", { owner: WILD, x: 8, y: 5 });
  return sim;
}

export function runGame(sim: Sim, commands: readonly LoggedCommand[]): GameRun {
  const hashes: string[] = [];
  const events: SimEvent[] = [];
  const eventTicks: Record<string, number[]> = {};
  for (let tick = 0; tick < GAME_TICKS; tick++) {
    for (const entry of commands.filter((candidate) => candidate.tick === tick)) {
      sim.submit(entry.command, entry.player);
    }
    const stepped = sim.step();
    events.push(...stepped);
    for (const { type } of stepped) eventTicks[type] = [...(eventTicks[type] ?? []), tick];
    hashes.push(hashWorld(sim.world));
  }
  return { sim, hashes, events, eventTicks };
}
