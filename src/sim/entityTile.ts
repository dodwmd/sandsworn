import type { EntityStore } from "./entities";
import { toInt } from "./fixed";
import type { Point } from "./pathfinding";

export function tileOf(world: { readonly store: EntityStore }, id: number): Point {
  return { x: toInt(world.store.x[id]), y: toInt(world.store.y[id]) };
}
