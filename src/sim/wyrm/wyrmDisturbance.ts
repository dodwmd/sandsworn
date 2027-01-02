import type { Rules } from "../../data/rules";
import { Disturbance } from "../disturbance";
import { ONE, THOUSANDTHS_PER_TILE, toInt } from "../fixed";
import type { Sim } from "../tick";
import type { World } from "../world";

export type DisturbanceRules = Pick<
  Rules,
  "disturbanceTicks" | "disturbanceRange" | "disturbanceCellSize"
>;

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
  world.disturbance.note(toInt(now.x), toInt(now.y));
}

export function installWyrmDisturbance(sim: Sim, rules: DisturbanceRules): void {
  const { width, height } = sim.world.grid;
  sim.world.disturbance = new Disturbance(width, height, {
    ticks: rules.disturbanceTicks,
    range: Math.floor((rules.disturbanceRange * ONE) / THOUSANDTHS_PER_TILE),
    cellSize: rules.disturbanceCellSize,
  });
  sim.systems.push((world) => {
    world.disturbance.settle();
  });
}
