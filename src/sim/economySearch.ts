import { toInt } from "./fixed";
import type { Point } from "./pathfinding";
import type { EconomyDefs } from "./economyDefs";
import type { Grid } from "./terrain";
import type { World } from "./world";

function squaredDistance(a: Point, b: Point): number {
  return (a.x - b.x) ** 2 + (a.y - b.y) ** 2;
}

export function tileOf(world: World, id: number): Point {
  return { x: toInt(world.store.x[id]), y: toInt(world.store.y[id]) };
}

export function nearestGlint(grid: Grid, from: Point): Point | null {
  let best: Point | null = null;
  let bestDistance = Infinity;
  for (let index = 0; index < grid.glints.length; index++) {
    if (grid.glints[index] <= 0) continue;
    const cell = { x: index % grid.width, y: Math.floor(index / grid.width) };
    const distance = squaredDistance(cell, from);
    if (distance < bestDistance) {
      best = cell;
      bestDistance = distance;
    }
  }
  return best;
}

export function isRefineryOf(world: World, defs: EconomyDefs, id: number, owner: number): boolean {
  const { store } = world;
  return store.isAlive(id) && store.owner[id] === owner && defs.refineries.has(store.def[id]);
}

export function nearestRefinery(world: World, defs: EconomyDefs, harvester: number): number {
  const owner = world.store.owner[harvester];
  const from = tileOf(world, harvester);
  let best = -1;
  let bestDistance = Infinity;
  for (const id of world.store.alive()) {
    if (!isRefineryOf(world, defs, id, owner)) continue;
    const distance = squaredDistance(tileOf(world, id), from);
    if (distance < bestDistance) {
      best = id;
      bestDistance = distance;
    }
  }
  return best;
}
