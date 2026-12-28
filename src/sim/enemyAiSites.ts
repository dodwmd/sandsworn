import type { Point } from "../ai/types";
import type { Footprint } from "./footprints";
import { canPlaceStructure } from "./placement";
import type { World } from "./world";

function squaredDistance(a: Point, b: Point): number {
  return (a.x - b.x) ** 2 + (a.y - b.y) ** 2;
}

export function findPlacementSite(
  world: World,
  open: ReadonlySet<number>,
  footprint: Footprint,
  near: Point,
): Point | undefined {
  const { grid } = world;
  let best: Point | undefined;
  let bestDistance = Infinity;
  for (let y = 0; y < grid.height; y++) {
    for (let x = 0; x < grid.width; x++) {
      const distance = squaredDistance({ x, y }, near);
      if (distance >= bestDistance || !open.has(grid.idx(x, y))) continue;
      if (canPlaceStructure(grid, { x, y, ...footprint }, (index) => !open.has(index)).ok) {
        best = { x, y };
        bestDistance = distance;
      }
    }
  }
  return best;
}
