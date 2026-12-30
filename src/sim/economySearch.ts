import { refinerySpecAt, type EconomyTables, type RefinerySpec } from "./economyTables";
import { tileOf } from "./entityTile";
import type { Point } from "./pathfinding";
import type { World } from "./world";

export const REACH = 1;

export interface RefineryTarget {
  readonly id: number;
  readonly spec: RefinerySpec;
}

export function isWithin(a: Point, b: Point, reach: number): boolean {
  return Math.abs(a.x - b.x) <= reach && Math.abs(a.y - b.y) <= reach;
}

export function squaredDistance(a: Point, b: Point): number {
  return (a.x - b.x) ** 2 + (a.y - b.y) ** 2;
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
