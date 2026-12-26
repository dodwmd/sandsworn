import { fromInt, toInt } from "../../../src/sim/fixed";
import type { EconomyDefs } from "../../../src/sim/economyDefs";
import { createEconomySystem } from "../../../src/sim/economy";
import type { Command } from "../../../src/sim/commands";
import { Sim } from "../../../src/sim/tick";
import { createWorld, spawnEntity, type Player, type World } from "../../../src/sim/world";

export const HARVESTER_DEF = 1;
export const REFINERY_DEF = 2;
export const CAPACITY = 20;
export const RATE = 5;
export const UNLOAD_RATE = 4;
export const CREDITS_PER_UNIT = 3;
const MOVE_ORDER = 1;

export const standardDefs: EconomyDefs = {
  harvesters: new Map([[HARVESTER_DEF, { capacity: CAPACITY, rate: RATE }]]),
  refineries: new Map([
    [
      REFINERY_DEF,
      { unloadRate: UNLOAD_RATE, creditsPerUnit: CREDITS_PER_UNIT, footprint: { w: 2, h: 2 } },
    ],
  ]),
};

const players = (): Player[] => [
  { id: 0, factionId: "a", supplies: 100, powerProduced: 0, powerUsed: 0, isAI: false },
  { id: 1, factionId: "b", supplies: 50, powerProduced: 0, powerUsed: 0, isAI: true },
];

function stepToward(world: World, id: number): void {
  const { store } = world;
  const dx = Math.sign(store.destX[id] - toInt(store.x[id]));
  const dy = Math.sign(store.destY[id] - toInt(store.y[id]));
  store.x[id] += fromInt(dx);
  store.y[id] += fromInt(dy);
  if (dx === 0 && dy === 0) store.order[id] = 0;
}

function straightLineMover(world: World): void {
  for (const id of world.store.alive()) {
    if (world.store.order[id] === MOVE_ORDER) stepToward(world, id);
  }
}

export interface SimOptions {
  defs?: EconomyDefs;
  mover?: boolean;
}

export function makeEconomySim({ defs = standardDefs, mover = true }: SimOptions = {}): Sim {
  const sim = new Sim(createWorld({ width: 24, height: 24, seed: 3, players: players() }));
  if (mover) sim.systems.push(straightLineMover);
  sim.systems.push(createEconomySystem(defs));
  return sim;
}

export function spawnAt(
  sim: Sim,
  def: number,
  owner: number,
  tile: readonly [number, number],
): number {
  const [x, y] = tile;
  return spawnEntity(sim.world, { def, kind: 1, owner, x: fromInt(x), y: fromInt(y), hp: 100 });
}

export function runTicks(sim: Sim, count: number): void {
  for (let i = 0; i < count; i++) sim.step();
}

export function harvestCommand(unitIds: number[], x: number, y: number): Command {
  return { type: "harvest", unitIds, x, y };
}

export interface Scene {
  sim: Sim;
  harvester: number;
  refinery: number;
}

export function scene(glintAmount = 1000): Scene {
  const sim = makeEconomySim();
  sim.world.grid.setGlint(6, 2, glintAmount);
  const harvester = spawnAt(sim, HARVESTER_DEF, 0, [2, 2]);
  const refinery = spawnAt(sim, REFINERY_DEF, 0, [10, 2]);
  return { sim, harvester, refinery };
}

export function order(sim: Sim, ids: number[], x = 6, y = 2): void {
  sim.submit(harvestCommand(ids, x, y), 0);
}

export function stateOf(sim: Sim, id: number): number {
  return sim.world.store.state[id];
}

export function cargoOf(sim: Sim, id: number): number {
  return sim.world.store.cargo[id];
}

export function digest(sim: Sim): string {
  const { world } = sim;
  return JSON.stringify({
    snapshot: sim.snapshot(),
    supplies: world.players.map((p) => p.supplies),
    glints: Array.from(world.grid.glints),
    cargo: Array.from(world.store.cargo.slice(0, world.store.highWater)),
    state: Array.from(world.store.state.slice(0, world.store.highWater)),
  });
}
