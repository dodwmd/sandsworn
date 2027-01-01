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

function approachTiles(grid: World["grid"], cells: readonly Point[]): Uint8Array {
  const tiles = new Uint8Array(grid.width * grid.height);
  for (const cell of cells) {
    for (const { x, y } of approaches(cell)) if (grid.inBounds(x, y)) tiles[grid.idx(x, y)] = 1;
  }
  return tiles;
}

function nearestByWalking(
  { world, view }: GlintContext,
  from: Point,
  candidates: readonly Point[],
): Point | null {
  const { grid } = world;
  const goals = approachTiles(grid, candidates);
  const costs = pathCosts(grid, from, (x, y) => view.underStructure(x, y), goals);
  let best: Point | null = null;
  let bestWalking = UNREACHED;
  let bestStraight = Infinity;
  for (const cell of candidates) {
    const walking = walkingCost(cell, costs, grid);
    const straight = squaredDistance(cell, from);
    if (walking < bestWalking || (walking === bestWalking && straight < bestStraight)) {
      best = cell;
      bestWalking = walking;
      bestStraight = straight;
    }
  }
  return best;
}

export function glintChoice(
  context: GlintContext,
  harvester: number,
  from: Point,
  failed: readonly number[],
): Choice {
  const { grid } = context.world;
  const cells = glintCells(context.world);
  const now = context.view.reacher(harvester, "now");
  const reachable = cells.filter((cell) => now(approaches(cell)));
  const open = reachable.filter((cell) => !failed.includes(grid.idx(cell.x, cell.y)));
  const target = nearestByWalking(context, from, open);
  if (target) return { kind: "go", target };
  const structures = context.view.reacher(harvester, "structures");
  return cells.some((cell) => structures(approaches(cell))) ? WAIT : GIVE_UP;
}
