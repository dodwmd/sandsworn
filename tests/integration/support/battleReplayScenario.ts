import { rawGameContent } from "../../../src/data/content";
import { loadGameData } from "../../../src/data/loader";
import type { LoggedCommand } from "../../../src/sim/commands";
import { createDefLookup } from "../../../src/sim/defs";
import { installGameSystems } from "../../../src/sim/gameSystems";
import { hashWorld } from "../../../src/sim/hash";
import { Sim } from "../../../src/sim/tick";
import { createWorld, type Player, type SimEvent } from "../../../src/sim/world";
import { requireLevel, spawnShipped } from "../../unit/support/shippedData";

export const BATTLE_TICKS = 500;
export const BATTLE_SEED = 11;
const SIZE = 32;

const data = loadGameData(rawGameContent);
const defs = createDefLookup(data);

const players: Player[] = [
  { id: 0, factionId: "meridian", supplies: 0, powerProduced: 0, powerUsed: 0, isAI: false },
  { id: 1, factionId: "tessarine", supplies: 0, powerProduced: 0, powerUsed: 0, isAI: true },
];

interface BattleIds {
  readonly tank: number;
  readonly buggy: number;
  readonly yard: number;
  readonly barracks: number;
}

export interface BattleRun {
  readonly sim: Sim;
  readonly ids: BattleIds;
  readonly hashes: string[];
  readonly eventTicks: Record<string, number[]>;
  readonly events: SimEvent[];
}

interface Built {
  readonly sim: Sim;
  readonly ids: BattleIds;
}

function buildBattle(seed: number): Built {
  const sim = new Sim(createWorld({ width: SIZE, height: SIZE, seed, players }));
  installGameSystems(sim, data, requireLevel(data, "level-01"));
  const put = (id: string, owner: number, x: number, y: number): number =>
    spawnShipped(sim, defs, id, { owner, x, y });
  put("yard", 0, 20, 24);
  put("infantry", 0, 8, 13);
  put("infantry", 0, 9, 14);
  const tank = put("medium-tank", 0, 11, 16);
  const buggy = put("scout-buggy", 0, 22, 8);
  const yard = put("yard", 1, 10, 8);
  const barracks = put("barracks", 1, 24, 4);
  put("infantry", 1, 12, 13);
  put("infantry", 1, 13, 14);
  const turret = put("emplacement", 1, 12, 12);
  sim.world.store.hp[yard] = 150;
  sim.world.store.hp[barracks] = 20;
  sim.world.store.hp[turret] = 100;
  return { sim, ids: { tank, buggy, yard, barracks } };
}

function battleScript(ids: BattleIds): LoggedCommand[] {
  return [
    { tick: 0, player: 0, command: { type: "attackMove", unitIds: [1, 2], x: 10, y: 13 } },
    { tick: 5, player: 0, command: { type: "attack", unitIds: [ids.tank], targetId: ids.yard } },
    { tick: 3, player: 0, command: { type: "attackMove", unitIds: [ids.buggy], x: 23, y: 8 } },
    {
      tick: 10,
      player: 0,
      command: { type: "attack", unitIds: [ids.buggy], targetId: ids.barracks },
    },
  ];
}

export function runBattle(seed: number): BattleRun {
  const { sim, ids } = buildBattle(seed);
  const script = battleScript(ids);
  const hashes: string[] = [];
  const events: SimEvent[] = [];
  const eventTicks: Record<string, number[]> = {};
  for (let tick = 0; tick < BATTLE_TICKS; tick++) {
    for (const entry of script.filter((candidate) => candidate.tick === tick)) {
      sim.submit(entry.command, entry.player);
    }
    const stepped = sim.step();
    events.push(...stepped);
    for (const { type } of stepped) {
      if (type !== "unitFired") eventTicks[type] = [...(eventTicks[type] ?? []), tick];
    }
    hashes.push(hashWorld(sim.world));
  }
  return { sim, ids, hashes, eventTicks, events };
}
