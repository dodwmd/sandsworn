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

interface Glint {
  readonly cell: Point;
  readonly approaches: readonly Point[];
}

function glintsOf(world: World): Glint[] {
  const { grid } = world;
  const glints: Glint[] = [];
  for (let index = 0; index < grid.glints.length; index++) {
    if (grid.glints[index] <= 0) continue;
    const cell = { x: index % grid.width, y: Math.floor(index / grid.width) };
    glints.push({ cell, approaches: approachesOf(cell, grid) });
  }
  return glints;
}

function approachesOf(cell: Point, grid: World["grid"]): Point[] {
  const tiles: Point[] = [];
  for (let dy = -1; dy <= 1; dy++) {
    for (let dx = -1; dx <= 1; dx++) {
      if (grid.inBounds(cell.x + dx, cell.y + dy)) tiles.push({ x: cell.x + dx, y: cell.y + dy });
    }
  }
  return tiles;
}

function goalTiles(grid: World["grid"], glints: readonly Glint[]): Uint8Array {
  const tiles = new Uint8Array(grid.width * grid.height);
  for (const { approaches } of glints) {
    for (const { x, y } of approaches) tiles[grid.idx(x, y)] = 1;
  }
  return tiles;
}

function walkingCost({ approaches }: Glint, costs: Int32Array, grid: World["grid"]): number {
  let best = UNREACHED;
  for (const { x, y } of approaches) best = Math.min(best, costs[grid.idx(x, y)]);
  return best;
}

function nearestByWalking(
  { world, view }: GlintContext,
  from: Point,
  candidates: readonly Glint[],
): Point | null {
  if (candidates.length === 0) return null;
  const { grid } = world;
  const goals = goalTiles(grid, candidates);
  const costs = pathCosts(grid, from, (x, y) => view.underStructure(x, y), goals);
  let best: Point | null = null;
  let bestWalking = UNREACHED;
  let bestStraight = Infinity;
  for (const glint of candidates) {
    const walking = walkingCost(glint, costs, grid);
    const straight = squaredDistance(glint.cell, from);
    if (walking < bestWalking || (walking === bestWalking && straight < bestStraight)) {
      best = glint.cell;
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
  const glints = glintsOf(context.world);
  const now = context.view.reacher(harvester, "movable");
  const open = glints.filter(
    ({ cell, approaches }) => !failed.includes(grid.idx(cell.x, cell.y)) && now(approaches),
  );
  const target = nearestByWalking(context, from, open);
  if (target) return { kind: "go", target };
  const structures = context.view.reacher(harvester, "structures");
  return glints.some(({ approaches }) => structures(approaches)) ? WAIT : GIVE_UP;
}
