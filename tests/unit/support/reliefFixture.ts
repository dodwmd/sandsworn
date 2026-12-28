import { rawGameContent } from "../../../src/data/content";
import { loadGameData, type GameData } from "../../../src/data/loader";
import { loadRules } from "../../../src/data/rules";
import rulesJson from "../../../src/data/rules.json";
import { createDefLookup } from "../../../src/sim/defs";
import { installGameSystems } from "../../../src/sim/gameSystems";
import { Sim } from "../../../src/sim/tick";
import { createWorld, type Player, type SimEvent } from "../../../src/sim/world";
import { requireLevel, spawnShipped } from "./shippedData";

export const data = loadGameData(rawGameContent);
export const defs = createDefLookup(data);
export const relief = loadRules(rulesJson).replacementHarvester;
export const SIZE = 48;
export const REFINERY = { x: 20, y: 20 };
export const FACTORY = { x: 30, y: 30 };
export const HARVESTER = defs.unit("harvester")?.index ?? -1;
export const LIFTER = defs.unit("lifter")?.index ?? -1;
export const HARVESTER_COST = defs.unit("harvester")?.def.cost ?? 0;
export const callTick = relief.intervalTicks;
export const settledTick = callTick + 600;
const LEVEL = requireLevel(data, "level-01");

export interface Seat {
  readonly supplies?: number;
  readonly isAI?: boolean;
  readonly refinery?: boolean;
  readonly refineryAt?: { x: number; y: number };
  readonly factionId?: string;
}

export function seatOf(id: number, factionId: string, supplies: number, isAI: boolean): Player {
  return { id, factionId, supplies, powerProduced: 0, powerUsed: 0, isAI };
}

export function simFor(players: Player[], source: GameData = data): Sim {
  const sim = new Sim(createWorld({ width: SIZE, height: SIZE, seed: 5, players }));
  installGameSystems(sim, source, LEVEL);
  return sim;
}

export function newSim(seat: Seat = {}): Sim {
  const { supplies = 0, isAI = false, refinery = true, refineryAt = REFINERY } = seat;
  const sim = simFor([seatOf(0, seat.factionId ?? "meridian", supplies, isAI)]);
  if (refinery) spawnShipped(sim, defs, "refinery", { owner: 0, ...refineryAt });
  return sim;
}

export function idsOf(sim: Sim, def: number): number[] {
  const { store } = sim.world;
  return [...store.alive()].filter((id) => store.def[id] === def);
}

export function runUntil(sim: Sim, tick: number): SimEvent[] {
  const events: SimEvent[] = [];
  while (sim.world.tick < tick) events.push(...sim.step());
  return events;
}
