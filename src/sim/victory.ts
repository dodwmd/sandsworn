import { Outcome } from "./battle";
import { structureCounts } from "./structureCounts";
import type { Sim } from "./tick";
import type { Player, World } from "./world";

function isBeaten(world: World, counts: Int32Array, ai: boolean): boolean {
  const side = world.players.filter((player) => player.isAI === ai);
  const fielded = side.some((player) => world.battle.seen[player.id] === 1);
  return fielded && side.every((player) => counts[player.id] === 0);
}

function conclude(world: World, outcome: number, humans: readonly Player[]): void {
  const type = outcome === Outcome.Victory ? "victory" : "defeat";
  world.battle.outcome = outcome;
  for (const { id } of humans) world.events.push({ type, player: id });
}

function evaluate(world: World): void {
  if (world.battle.outcome !== Outcome.Running) return;
  const counts = structureCounts(world);
  const humans = world.players.filter((player) => !player.isAI);
  if (isBeaten(world, counts, false)) {
    conclude(
      world,
      Outcome.Defeat,
      humans.filter((player) => world.battle.seen[player.id] === 1),
    );
  } else if (isBeaten(world, counts, true)) {
    conclude(world, Outcome.Victory, humans);
  }
}

export function installVictory(sim: Sim): void {
  sim.systems.push(evaluate);
}
