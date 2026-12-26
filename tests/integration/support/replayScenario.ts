import type { Command, LoggedCommand } from "../../../src/sim/commands";
import { hashWorld } from "../../../src/sim/hash";
import { Rng } from "../../../src/sim/rng";
import { Sim, type System } from "../../../src/sim/tick";
import { createWorld, spawnEntity, type Player, type World } from "../../../src/sim/world";

export const TICKS = 40;
const SIZE = 16;
const MOVING = 1;

const players: Player[] = [
  { id: 0, factionId: "a", supplies: 100, powerProduced: 10, powerUsed: 4, isAI: false },
  { id: 1, factionId: "b", supplies: 50, powerProduced: 0, powerUsed: 0, isAI: true },
];

export const script: LoggedCommand[] = [
  { tick: 0, player: 0, command: { type: "move", unitIds: [0, 1], x: 12, y: 3 } },
  { tick: 4, player: 1, command: { type: "move", unitIds: [2], x: 2, y: 9 } },
  { tick: 9, player: 0, command: { type: "move", unitIds: [1], x: 5, y: 14 } },
  { tick: 20, player: 0, command: { type: "stop", unitIds: [0] } },
];

function applyOrder(world: World, command: Command): void {
  if (command.type === "move") {
    for (const id of command.unitIds) {
      world.store.order[id] = MOVING;
      world.store.destX[id] = command.x;
      world.store.destY[id] = command.y;
    }
  } else if (command.type === "stop") {
    for (const id of command.unitIds) world.store.order[id] = 0;
  }
}

function stepToward(position: number, destination: number, jitter: number): number {
  return position + Math.sign(destination - position) * (1 + jitter);
}

function advanceMovers(world: World): void {
  const rng = new Rng(world.rngState);
  for (const id of world.store.alive()) {
    if (world.store.order[id] !== MOVING) continue;
    const { x, y, destX, destY } = world.store;
    const jitter = rng.int(0, 1);
    x[id] = stepToward(x[id], destX[id], jitter);
    y[id] = stepToward(y[id], destY[id], jitter);
  }
  world.rngState = rng.state;
}

function orderSystem(sim: Sim): System {
  let applied = 0;
  return (world) => {
    const log = sim.log;
    for (const entry of log.slice(applied)) applyOrder(world, entry.command);
    applied = log.length;
    advanceMovers(world);
  };
}

export function buildSim(seed: number): Sim {
  const world = createWorld({ width: SIZE, height: SIZE, seed, players });
  const spawn = (owner: number, x: number, y: number): number =>
    spawnEntity(world, { def: 3, kind: 1, owner, x, y, hp: 90 });
  spawn(0, 1, 1);
  spawn(0, 2, 1);
  spawn(1, 14, 14);
  const sim = new Sim(world);
  sim.systems.push(orderSystem(sim));
  return sim;
}

export function run(sim: Sim, commands: readonly LoggedCommand[], ticks = TICKS): string[] {
  const hashes: string[] = [];
  for (let tick = 0; tick < ticks; tick++) {
    for (const entry of commands.filter((candidate) => candidate.tick === tick)) {
      sim.submit(entry.command, entry.player);
    }
    sim.step();
    hashes.push(hashWorld(sim.world));
  }
  return hashes;
}
