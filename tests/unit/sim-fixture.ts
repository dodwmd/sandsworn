import { expect } from "vitest";
import { Sim } from "../../src/sim/tick";
import type { Command } from "../../src/sim/commands";
import { createWorld, spawnEntity, type Player } from "../../src/sim/world";

const players: Player[] = [
  { id: 0, factionId: "a", supplies: 100, powerProduced: 10, powerUsed: 4, isAI: false },
  { id: 1, factionId: "b", supplies: 50, powerProduced: 0, powerUsed: 0, isAI: true },
];

export function makeSim(
  width = 8,
  height = 8,
): { sim: Sim; mine: number; mine2: number; theirs: number } {
  const sim = new Sim(createWorld({ width, height, seed: 7, players }), new Int32Array(0));
  const spawn = (owner: number, x: number): number =>
    spawnEntity(sim.world, { def: 3, kind: 1, owner, x, y: 5, hp: 90 });
  return { sim, mine: spawn(0, 11), mine2: spawn(0, 12), theirs: spawn(1, 13) };
}

export function rejections(sim: Sim, command: unknown, player: number): string[] {
  sim.submit(command as Command, player);
  const events = sim.step();
  expect(sim.log).toHaveLength(0);
  return events.flatMap((e) => (e.type === "commandRejected" ? [e.reason] : []));
}
