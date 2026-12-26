import { EntityKind } from "./defs";
import { keyOf, tilesHeldBy, type DockContext } from "./economyDock";
import type { Point } from "./pathfinding";
import { findPath } from "./pathfinding";
import { REACH } from "./economySearch";

type ReachContext = Pick<DockContext, "world" | "footprints">;

export function approaches(cell: Point): Point[] {
  const tiles: Point[] = [];
  for (let dy = -REACH; dy <= REACH; dy++) {
    for (let dx = -REACH; dx <= REACH; dx++) tiles.push({ x: cell.x + dx, y: cell.y + dy });
  }
  return tiles;
}

export function isWalledOff(
  { world, footprints }: ReachContext,
  from: Point,
  cell: Point,
): boolean {
  const structures = tilesHeldBy(world, footprints, -1, EntityKind.structure);
  const blocked = (x: number, y: number): boolean => structures.has(keyOf(world, { x, y }));
  return !approaches(cell).some((tile) => findPath(world.grid, from, tile, { blocked }).reachable);
}
