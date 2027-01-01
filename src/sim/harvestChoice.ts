import { squaredDistance } from "./economySearch";
import { UNREACHED, pathCosts } from "./pathCosts";
import type { Point } from "./pathfinding";
import type { ReachView } from "./reachView";
import type { World } from "./world";

export type Choice =
  | { readonly kind: "go"; readonly target: Point }
  | { readonly kind: "wait" }
  | { readonly kind: "giveUp" };

export const WAIT: Choice = { kind: "wait" };
export const GIVE_UP: Choice = { kind: "giveUp" };

export interface GlintContext {
  readonly world: World;
  readonly view: ReachView;
}

function approaches(cell: Point): Point[] {
  const tiles: Point[] = [];
  for (let dy = -1; dy <= 1; dy++) {
    for (let dx = -1; dx <= 1; dx++) tiles.push({ x: cell.x + dx, y: cell.y + dy });
  }
  return tiles;
}

function glintCells(world: World): Point[] {
  const { grid } = world;
  const cells: Point[] = [];
  for (let index = 0; index < grid.glints.length; index++) {
    if (grid.glints[index] > 0)
      cells.push({ x: index % grid.width, y: Math.floor(index / grid.width) });
  }
  return cells;
}

function walkingCost(cell: Point, costs: Int32Array, grid: World["grid"]): number {
  let best = UNREACHED;
  for (const { x, y } of approaches(cell)) {
    if (grid.inBounds(x, y)) best = Math.min(best, costs[grid.idx(x, y)]);
  }
  return best;
}

function nearestMatching(
  cells: readonly Point[],
  rank: (cell: Point) => readonly [number, number],
  accepts: (cell: Point) => boolean,
): Point | null {
  let best: Point | null = null;
  let bestRank: readonly [number, number] = [Infinity, Infinity];
  for (const cell of cells) {
    const [walking, straight] = rank(cell);
    const closer = walking < bestRank[0] || (walking === bestRank[0] && straight < bestRank[1]);
    if (closer && accepts(cell)) {
      best = cell;
      bestRank = [walking, straight];
    }
  }
  return best;
}

export function glintChoice(
  { world, view }: GlintContext,
  harvester: number,
  from: Point,
  failed: readonly number[],
): Choice {
  const { grid } = world;
  const cells = glintCells(world);
  const now = view.reacher(harvester, "now");
  const costs = pathCosts(grid, from, (x, y) => view.underStructure(x, y));
  const byWalking = (cell: Point): readonly [number, number] => [
    walkingCost(cell, costs, grid),
    squaredDistance(cell, from),
  ];
  const open = cells.filter((cell) => !failed.includes(grid.idx(cell.x, cell.y)));
  const target = nearestMatching(open, byWalking, (cell) => now(approaches(cell)));
  if (target) return { kind: "go", target };
  const structures = view.reacher(harvester, "structures");
  const reachable = nearestMatching(cells, byWalking, (cell) => structures(approaches(cell)));
  return reachable ? WAIT : GIVE_UP;
}
