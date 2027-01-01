import { ONE, fromInt, fsqrt } from "./fixed";
import { NodeHeap } from "./nodeHeap";
import type { Grid } from "./terrain";

export interface Point {
  x: number;
  y: number;
}

export interface PathResult {
  reachable: boolean;
  steps: Point[];
}

export interface PathOptions {
  blocked?: (x: number, y: number) => boolean;
  safeOnly?: boolean;
  closest?: boolean;
  /** Passable at a penalty; a closest-point fallback never ends on or beyond one. */
  soft?: (x: number, y: number) => boolean;
}

type Walkable = (x: number, y: number) => boolean;

const DIAGONAL_COST = fsqrt(fromInt(2));
const SOFT_PENALTY = 32 * ONE;
const UNSEEN = 0x7fffffff;

const DIRECTIONS: readonly (readonly [number, number])[] = [
  [0, -1],
  [1, 0],
  [0, 1],
  [-1, 0],
  [1, -1],
  [1, 1],
  [-1, 1],
  [-1, -1],
];

const KIND_FIRM = 1;
const KIND_SOFT = 2;
const KIND_BLOCKED = 3;

const UNREACHABLE: PathResult = { reachable: false, steps: [] };

class AStar {
  private readonly width: number;
  private readonly cost: Int32Array;
  private readonly previous: Int32Array;
  private readonly closed: Uint8Array;
  private readonly viaSoft: Uint8Array | undefined;
  private readonly height: number;
  private readonly soft: Walkable | undefined;
  private readonly kinds: Uint8Array;
  private readonly open = new NodeHeap();
  private nearest = -1;

  constructor(
    grid: Grid,
    private readonly goal: Point,
    private readonly walkable: Walkable,
    private readonly settings: { closest: boolean; soft: Walkable | undefined },
  ) {
    const size = grid.width * grid.height;
    this.width = grid.width;
    this.height = grid.height;
    this.kinds = new Uint8Array(size);
    this.cost = new Int32Array(size).fill(UNSEEN);
    this.previous = new Int32Array(size).fill(-1);
    this.closed = new Uint8Array(size);
    this.soft = settings.soft;
    this.viaSoft = settings.soft ? new Uint8Array(size) : undefined;
  }

  run(from: Point): PathResult {
    const start = this.indexOf(from.x, from.y);
    const goal = this.indexOf(this.goal.x, this.goal.y);
    this.cost[start] = 0;
    this.open.push(start, this.heuristic(from.x, from.y));
    while (!this.open.isEmpty()) {
      const current = this.open.pop();
      if (this.closed[current] === 1) continue;
      this.closed[current] = 1;
      this.trackNearest(current);
      if (current === goal) return { reachable: true, steps: this.buildPath(start, goal) };
      this.expand(current);
    }
    return this.closestOrUnreachable(start);
  }

  private closestOrUnreachable(start: number): PathResult {
    if (!this.settings.closest || this.nearest === start) return UNREACHABLE;
    return { reachable: true, steps: this.buildPath(start, this.nearest) };
  }

  private trackNearest(index: number): void {
    const best = this.nearest;
    if (this.viaSoft?.[index] === 1) return;
    const closer = best < 0 || this.distanceToGoal(index) < this.distanceToGoal(best);
    if (closer) this.nearest = index;
  }

  private distanceToGoal(index: number): number {
    return this.heuristic(index % this.width, Math.floor(index / this.width));
  }

  private indexOf(x: number, y: number): number {
    return y * this.width + x;
  }

  private heuristic(x: number, y: number): number {
    const dx = Math.abs(x - this.goal.x);
    const dy = Math.abs(y - this.goal.y);
    return (dx + dy) * ONE + (DIAGONAL_COST - 2 * ONE) * Math.min(dx, dy);
  }

  private expand(index: number): void {
    const cx = index % this.width;
    const cy = Math.floor(index / this.width);
    for (const [dx, dy] of DIRECTIONS) {
      if (this.canStep(cx, cy, dx, dy)) this.relax(index, cx + dx, cy + dy, dx !== 0 && dy !== 0);
    }
  }

  private canStep(cx: number, cy: number, dx: number, dy: number): boolean {
    if (this.kindAt(cx + dx, cy + dy) === KIND_BLOCKED) return false;
    const diagonal = dx !== 0 && dy !== 0;
    return (
      !diagonal ||
      (this.kindAt(cx + dx, cy) === KIND_FIRM && this.kindAt(cx, cy + dy) === KIND_FIRM)
    );
  }

  private kindAt(x: number, y: number): number {
    if (x < 0 || y < 0 || x >= this.width || y >= this.height) return KIND_BLOCKED;
    const index = this.indexOf(x, y);
    if (this.kinds[index] === 0) this.kinds[index] = this.classify(x, y);
    return this.kinds[index];
  }

  private classify(x: number, y: number): number {
    if (!this.walkable(x, y)) return KIND_BLOCKED;
    return this.soft?.(x, y) ? KIND_SOFT : KIND_FIRM;
  }

  private relax(from: number, nx: number, ny: number, diagonal: boolean): void {
    const next = this.indexOf(nx, ny);
    if (this.closed[next] === 1) return;
    const isSoft = this.kindAt(nx, ny) === KIND_SOFT;
    const newCost =
      this.cost[from] + (diagonal ? DIAGONAL_COST : ONE) + (isSoft ? SOFT_PENALTY : 0);
    if (newCost >= this.cost[next]) return;
    this.cost[next] = newCost;
    if (this.viaSoft) this.viaSoft[next] = isSoft || this.viaSoft[from] === 1 ? 1 : 0;
    this.previous[next] = from;
    this.open.push(next, newCost + this.heuristic(nx, ny));
  }

  private buildPath(start: number, goal: number): Point[] {
    const path: Point[] = [];
    for (let i = goal; i !== start; i = this.previous[i]) {
      path.push({ x: i % this.width, y: Math.floor(i / this.width) });
    }
    return path.reverse();
  }
}

function walkability(grid: Grid, { blocked, safeOnly }: PathOptions): Walkable {
  return (x, y) =>
    grid.inBounds(x, y) && (!safeOnly || grid.isSafe(x, y)) && !(blocked?.(x, y) ?? false);
}

export function findPath(
  grid: Grid,
  from: Point,
  to: Point,
  options: PathOptions = {},
): PathResult {
  if (!grid.inBounds(from.x, from.y)) return UNREACHABLE;
  if (from.x === to.x && from.y === to.y) return { reachable: true, steps: [] };
  const walkable = walkability(grid, options);
  if (!options.closest && !walkable(to.x, to.y)) return UNREACHABLE;
  return new AStar(grid, to, walkable, {
    closest: options.closest ?? false,
    soft: options.soft,
  }).run(from);
}
