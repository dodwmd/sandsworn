import { connectedGlint } from "./glintField";
import { squaredDistance } from "./economySearch";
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

function nearestMatching(
  cells: readonly Point[],
  from: Point,
  accepts: (cell: Point) => boolean,
): Point | null {
  let best: Point | null = null;
  let bestDistance = Infinity;
  for (const cell of cells) {
    const distance = squaredDistance(cell, from);
    if (distance < bestDistance && accepts(cell)) {
      best = cell;
      bestDistance = distance;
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
  const excluded = connectedGlint(grid, failed);
  const reaches = (cell: Point, mode: "now" | "structures"): boolean =>
    view.canReach(harvester, approaches(cell), mode);
  const open = cells.filter((cell) => !excluded.has(grid.idx(cell.x, cell.y)));
  const target = nearestMatching(open, from, (cell) => reaches(cell, "now"));
  if (target) return { kind: "go", target };
  return nearestMatching(cells, from, (cell) => reaches(cell, "structures")) ? WAIT : GIVE_UP;
}
