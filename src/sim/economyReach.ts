import { EntityKind } from "./defs";
import { keyOf, tilesHeldBy, type DockContext } from "./economyDock";
import { REACH } from "./economySearch";
import type { Point } from "./pathfinding";
import type { Grid } from "./terrain";

type ReachContext = Pick<DockContext, "world" | "footprints">;

const STEPS: readonly (readonly [number, number])[] = [
  [0, -1],
  [1, 0],
  [0, 1],
  [-1, 0],
];

export function approaches(cell: Point): Point[] {
  const tiles: Point[] = [];
  for (let dy = -REACH; dy <= REACH; dy++) {
    for (let dx = -REACH; dx <= REACH; dx++) tiles.push({ x: cell.x + dx, y: cell.y + dy });
  }
  return tiles;
}

function floodFrom(grid: Grid, from: Point, isOpen: (index: number) => boolean): Uint8Array {
  const seen = new Uint8Array(grid.width * grid.height);
  if (!grid.inBounds(from.x, from.y)) return seen;
  const queue = [grid.idx(from.x, from.y)];
  seen[queue[0]] = 1;
  for (const index of queue) {
    const x = index % grid.width;
    const y = Math.floor(index / grid.width);
    for (const [dx, dy] of STEPS) {
      if (!grid.inBounds(x + dx, y + dy)) continue;
      const next = grid.idx(x + dx, y + dy);
      if (seen[next] === 1 || !isOpen(next)) continue;
      seen[next] = 1;
      queue.push(next);
    }
  }
  return seen;
}

export function isWalledOff(
  { world, footprints }: ReachContext,
  from: Point,
  cell: Point,
): boolean {
  const structures = tilesHeldBy(world, footprints, -1, EntityKind.structure);
  const seen = floodFrom(world.grid, from, (index) => !structures.has(index));
  return !approaches(cell).some(
    ({ x, y }) => world.grid.inBounds(x, y) && seen[keyOf(world, { x, y })] === 1,
  );
}
