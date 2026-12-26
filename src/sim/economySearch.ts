import { refinerySpecAt, type EconomyTables, type RefinerySpec } from "./economyTables";
import { toInt } from "./fixed";
import type { Point } from "./pathfinding";
import type { Grid } from "./terrain";
import type { World } from "./world";

export const REACH = 1;

export interface RefineryTarget {
  readonly id: number;
  readonly spec: RefinerySpec;
}

export function squaredDistance(a: Point, b: Point): number {
  return (a.x - b.x) ** 2 + (a.y - b.y) ** 2;
}

export function tileOf(world: World, id: number): Point {
  return { x: toInt(world.store.x[id]), y: toInt(world.store.y[id]) };
}

export function nearestGlint(grid: Grid, from: Point, skip?: Point): Point | null {
  let best: Point | null = null;
  let bestDistance = Infinity;
  for (let index = 0; index < grid.glints.length; index++) {
    if (grid.glints[index] <= 0) continue;
    const cell = { x: index % grid.width, y: Math.floor(index / grid.width) };
    if (skip && cell.x === skip.x && cell.y === skip.y) continue;
    const distance = squaredDistance(cell, from);
    if (distance < bestDistance) {
      best = cell;
      bestDistance = distance;
    }
  }
  return best;
}

export function refineryAt(world: World, tables: EconomyTables, id: number): RefineryTarget | null {
  const spec = world.store.isAlive(id) ? refinerySpecAt(tables, world.store.def[id]) : null;
  return spec ? { id, spec } : null;
}

export function nearestRefinery(
  world: World,
  tables: EconomyTables,
  harvester: number,
): RefineryTarget | null {
  const { store } = world;
  const from = tileOf(world, harvester);
  let best: RefineryTarget | null = null;
  let bestDistance = Infinity;
  for (const id of store.alive()) {
    const target =
      store.owner[id] === store.owner[harvester] ? refineryAt(world, tables, id) : null;
    if (!target) continue;
    const distance = squaredDistance(tileOf(world, id), from);
    if (distance < bestDistance) {
      best = target;
      bestDistance = distance;
    }
  }
  return best;
}
