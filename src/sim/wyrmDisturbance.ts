import type { Rules } from "../data/rules";
import { ONE, THOUSANDTHS_PER_TILE, toInt } from "./fixed";
import type { Sim } from "./tick";
import type { World } from "./world";
import { WyrmState } from "./wyrmMove";

export type DisturbanceRules = Pick<Rules, "disturbanceTicks" | "disturbanceRange">;

export interface Position {
  readonly x: number;
  readonly y: number;
}

export function positionOf(world: World, id: number): Position {
  return { x: world.store.x[id], y: world.store.y[id] };
}

export function noteWyrmMove(world: World, id: number, before: Position): void {
  const now = positionOf(world, id);
  if (now.x === before.x && now.y === before.y) return;
  const hunting = world.store.state[id] === WyrmState.Hunt;
  world.disturbance.note(toInt(now.x), toInt(now.y), !hunting);
}

export function installWyrmDisturbance(sim: Sim, rules: DisturbanceRules): void {
  sim.world.disturbance.settings = {
    ticks: rules.disturbanceTicks,
    range: Math.floor((rules.disturbanceRange * ONE) / THOUSANDTHS_PER_TILE),
  };
  sim.systems.push((world) => {
    world.disturbance.settle();
  });
}
