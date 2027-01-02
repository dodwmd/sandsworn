import { EntityKind } from "../defs";
import { toInt } from "../fixed";
import type { Point } from "../pathfinding";
import type { World } from "../world";

function playerStructureTiles(world: World): Point[] {
  const { store } = world;
  return [...store.alive()]
    .filter((id) => store.kind[id] === EntityKind.structure && store.owner[id] >= 0)
    .map((id) => ({ x: toInt(store.x[id]), y: toInt(store.y[id]) }));
}

function isClearOf(structures: readonly Point[], at: Point, distance: number): boolean {
  return structures.every(
    (structure) => Math.max(Math.abs(structure.x - at.x), Math.abs(structure.y - at.y)) >= distance,
  );
}

function squaredDistance(a: Point, b: Point): number {
  return (a.x - b.x) ** 2 + (a.y - b.y) ** 2;
}

export function farthestRespawnTile(world: World, from: Point, minPlayerDistance: number): Point {
  const { grid } = world;
  const structures = playerStructureTiles(world);
  let best = from;
  let bestDistance = -1;
  for (let y = 0; y < grid.height; y++) {
    for (let x = 0; x < grid.width; x++) {
      const tile = { x, y };
      const distance = squaredDistance(tile, from);
      const eligible = !grid.isSafe(x, y) && isClearOf(structures, tile, minPlayerDistance);
      if (eligible && distance > bestDistance) {
        best = tile;
        bestDistance = distance;
      }
    }
  }
  return best;
}
