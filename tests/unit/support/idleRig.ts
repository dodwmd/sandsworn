import { rawGameContent } from "../../../src/data/content";
import { loadGameData } from "../../../src/data/loader";
import { createDefLookup } from "../../../src/sim/defs";
import { installGameSystems } from "../../../src/sim/gameSystems";
import { Sim } from "../../../src/sim/tick";
import { createWorld, type Player } from "../../../src/sim/world";
import { requireLevel, spawnShipped } from "./shippedData";

const PLAYERS: Player[] = [
  { id: 0, factionId: "meridian", supplies: 0, powerProduced: 0, powerUsed: 0, isAI: false },
  { id: 1, factionId: "tessarine", supplies: 0, powerProduced: 0, powerUsed: 0, isAI: true },
];
export const SPOTTER = { x: 24, y: 20 };

export const data = loadGameData(rawGameContent);
export const defs = createDefLookup(data);

export function place(sim: Sim, id: string, owner: number, at: { x: number; y: number }): number {
  return spawnShipped(sim, defs, id, { owner, ...at });
}

export function newSim(withSpotter = true): Sim {
  const sim = new Sim(createWorld({ width: 64, height: 64, seed: 1, players: PLAYERS }));
  installGameSystems(sim, data, requireLevel(data, "level-01"));
  if (withSpotter) place(sim, "lifter", 0, SPOTTER);
  return sim;
}

export function stepFor(sim: Sim, ticks: number): void {
  for (let i = 0; i < ticks; i++) sim.step();
}
