import type { LoggedCommand } from "../../../src/sim/commands";
import { hashWorld } from "../../../src/sim/hash";
import { ONE, fromInt } from "../../../src/sim/fixed";
import { NO_FLIERS } from "../../unit/support/noFliers";
import { installMovement } from "../../../src/sim/movement";
import { Sim } from "../../../src/sim/tick";
import { createWorld, spawnEntity, type Player } from "../../../src/sim/world";

const MOVER_DEF = 3;

export const TICKS = 40;
export const REPLAY_SEED = 42;
const SIZE = 16;
const SPEED = ONE / 2;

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

function speeds(): Int32Array {
  const table = new Int32Array(MOVER_DEF + 1);
  table[MOVER_DEF] = SPEED;
  return table;
}

export function buildSim(seed: number): Sim {
  const world = createWorld({ width: SIZE, height: SIZE, seed, players });
  const spawn = (owner: number, x: number, y: number): number =>
    spawnEntity(world, { def: MOVER_DEF, kind: 1, owner, x: fromInt(x), y: fromInt(y), hp: 90 });
  spawn(0, 1, 1);
  spawn(0, 2, 1);
  spawn(1, 14, 14);
  const sim = new Sim(world);
  installMovement(sim, speeds(), [], NO_FLIERS);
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
