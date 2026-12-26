import { toInt } from "./fixed";
import { findNearestFree } from "./nearestFree";
import type { Point } from "./pathfinding";
import type { World } from "./world";

export const NEAREST_FREE_RADIUS = 12;

export function assignDistinctGoals(world: World, ids: readonly number[], target: Point): void {
  const { grid, store } = world;
  const taken = new Set<number>();
  const isTaken = (x: number, y: number): boolean => taken.has(grid.idx(x, y));
  const nearestFirst = [...ids].sort(
    (a, b) => distanceToTarget(world, a, target) - distanceToTarget(world, b, target) || a - b,
  );
  for (const id of nearestFirst) {
    const goal = findNearestFree(grid, target, isTaken, NEAREST_FREE_RADIUS);
    if (!goal) continue;
    taken.add(grid.idx(goal.x, goal.y));
    store.destX[id] = goal.x;
    store.destY[id] = goal.y;
  }
}

function distanceToTarget(world: World, id: number, target: Point): number {
  const { x, y } = world.store;
  return Math.max(Math.abs(toInt(x[id]) - target.x), Math.abs(toInt(y[id]) - target.y));
}
