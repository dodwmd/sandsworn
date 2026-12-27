import { expect } from "vitest";
import factions from "../../../src/data/factions.json";
import levels from "../../../src/data/levels/level-01.json";
import { loadGameData } from "../../../src/data/loader";
import story from "../../../src/data/story/level-01.json";
import structures from "../../../src/data/structures.json";
import units from "../../../src/data/units.json";
import { Order } from "../../../src/sim/orderState";
import { createDefLookup } from "../../../src/sim/defs";
import { defSpeedTable } from "../../../src/sim/unitSpeeds";
import { ONE, fromInt, toInt } from "../../../src/sim/fixed";
import { NO_FLIERS } from "./noFliers";
import { installMovement } from "../../../src/sim/movement";
import { Sim } from "../../../src/sim/tick";
import type { Command } from "../../../src/sim/commands";
import { createWorld, spawnEntity, type Player } from "../../../src/sim/world";

const players: Player[] = [
  { id: 0, factionId: "a", supplies: 0, powerProduced: 0, powerUsed: 0, isAI: false },
  { id: 1, factionId: "b", supplies: 0, powerProduced: 0, powerUsed: 0, isAI: true },
];
export const MAX_TICKS = 200;
export const STRUCTURE_DEF = 0;
export const UNIT_DEF = 1;
export const IMMOBILE_UNIT_DEF = 2;
const ONE_BY_ONE_STRUCTURE = { w: 1, h: 1 };

export function shippedSpeed(unitId: string): number {
  const tables = loadGameData({ factions, structures, units, levels: [levels], story });
  const lookup = createDefLookup(tables);
  return defSpeedTable(tables, lookup)[lookup.unit(unitId)?.index ?? -1];
}

export function makeSim(speed = ONE, size = 12, height = size): Sim {
  const world = createWorld({ width: size, height, seed: 3, players });
  const sim = new Sim(world);
  installMovement(sim, Int32Array.of(0, speed, 0), [ONE_BY_ONE_STRUCTURE], NO_FLIERS);
  return sim;
}

export function unit(sim: Sim, x: number, y: number, owner = 0): number {
  return spawnEntity(sim.world, {
    def: UNIT_DEF,
    kind: 1,
    owner,
    x: fromInt(x),
    y: fromInt(y),
    hp: 10,
  });
}

export function order(sim: Sim, command: Command, player = 0): void {
  sim.submit(command, player);
}

export function tile(sim: Sim, id: number): [number, number] {
  return [toInt(sim.world.store.x[id]), toInt(sim.world.store.y[id])];
}

export function ticksUntil(sim: Sim, done: () => boolean): number {
  let ticks = 0;
  do {
    sim.step();
    ticks++;
  } while (!done() && ticks < MAX_TICKS);
  return ticks;
}

export function positions(sim: Sim): string {
  const { x, y } = sim.snapshot();
  return `${[...x].join(",")}|${[...y].join(",")}`;
}

export function assertNoSharedTiles(sim: Sim, ids: number[]): void {
  const seen = new Set<string>();
  for (const id of ids) {
    const key = `${String(sim.world.store.x[id])},${String(sim.world.store.y[id])}`;
    expect(seen.has(key)).toBe(false);
    seen.add(key);
  }
}

export function sendAlong(sim: Sim, id: number, steps: { x: number; y: number }[]): void {
  const end = steps[steps.length - 1];
  const { store, paths } = sim.world;
  store.order[id] = Order.Move;
  store.destX[id] = end.x;
  store.destY[id] = end.y;
  paths.assign(id, steps);
}
