import { EntityKind } from "../defs";
import { toInt } from "../fixed";
import { despawnEntity, siteOf, type World } from "../world";
import { isPreyDef, type WyrmTable } from "./wyrmParams";

export function isTargetable(world: World, id: number): boolean {
  const { store } = world;
  return store.isAlive(id) && store.kind[id] === EntityKind.unit && store.carriedBy[id] < 0;
}

function isPrey(world: World, table: WyrmTable, id: number): boolean {
  const { store, grid } = world;
  if (!isTargetable(world, id) || !isPreyDef(table, store.def[id])) return false;
  return !grid.isSafe(toInt(store.x[id]), toInt(store.y[id]));
}

export function chebyshev(world: World, a: number, b: number): number {
  const { x, y } = world.store;
  return Math.max(Math.abs(x[a] - x[b]), Math.abs(y[a] - y[b]));
}

function nearestPrey(world: World, table: WyrmTable, wyrm: number, range: number): number {
  let best = -1;
  let bestDistance = range + 1;
  for (const id of world.store.alive()) {
    if (!isPrey(world, table, id)) continue;
    const distance = chebyshev(world, wyrm, id);
    if (distance < bestDistance) {
      best = id;
      bestDistance = distance;
    }
  }
  return best;
}

export function devourNearest(
  world: World,
  table: WyrmTable,
  wyrm: number,
  range: number,
): boolean {
  const prey = nearestPrey(world, table, wyrm, range);
  if (prey < 0) return false;
  world.events.push({ type: "unitDevoured", id: prey, ...siteOf(world, prey) });
  despawnEntity(world, prey);
  return true;
}
