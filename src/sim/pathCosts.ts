import { ONE, fromInt, fsqrt } from "./fixed";
import { NodeHeap } from "./nodeHeap";
import type { Point } from "./pathfinding";
import type { Grid } from "./terrain";

export const UNREACHED = 0x7fffffff;

const DIAGONAL_COST = fsqrt(fromInt(2));

const STEPS: readonly (readonly [number, number])[] = [
  [0, -1],
  [1, 0],
  [0, 1],
  [-1, 0],
  [1, -1],
  [1, 1],
  [-1, 1],
  [-1, -1],
];

class CostField {
  readonly costs: Int32Array;
  private readonly open = new NodeHeap();

  constructor(
    private readonly grid: Grid,
    private readonly isBlocked: (x: number, y: number) => boolean,
  ) {
    this.costs = new Int32Array(grid.width * grid.height).fill(UNREACHED);
  }

  spread(from: Point, goals: Uint8Array): void {
    const start = this.grid.idx(from.x, from.y);
    this.costs[start] = 0;
    this.open.push(start, 0);
    const closed = new Uint8Array(this.costs.length);
    let nearestGoal = UNREACHED;
    while (!this.open.isEmpty()) {
      const current = this.open.pop();
      if (closed[current] === 1) continue;
      if (this.costs[current] > nearestGoal) break;
      closed[current] = 1;
      if (goals[current] === 1) nearestGoal = this.costs[current];
      this.expand(current);
    }
  }

  private expand(index: number): void {
    const x = index % this.grid.width;
    const y = Math.floor(index / this.grid.width);
    for (const [dx, dy] of STEPS) {
      if (this.canStep(x, y, dx, dy)) this.relax(index, x + dx, y + dy, dx !== 0 && dy !== 0);
    }
  }

  private canStep(x: number, y: number, dx: number, dy: number): boolean {
    if (!this.isOpen(x + dx, y + dy)) return false;
    return dx === 0 || dy === 0 || (this.isOpen(x + dx, y) && this.isOpen(x, y + dy));
  }

  private isOpen(x: number, y: number): boolean {
    return this.grid.inBounds(x, y) && !this.isBlocked(x, y);
  }

  private relax(from: number, x: number, y: number, diagonal: boolean): void {
    const next = this.grid.idx(x, y);
    const cost = this.costs[from] + (diagonal ? DIAGONAL_COST : ONE);
    if (cost >= this.costs[next]) return;
    this.costs[next] = cost;
    this.open.push(next, cost);
  }
}

export function pathCosts(
  grid: Grid,
  from: Point,
  isBlocked: (x: number, y: number) => boolean,
  goals: Uint8Array,
): Int32Array {
  const field = new CostField(grid, isBlocked);
  if (grid.inBounds(from.x, from.y)) field.spread(from, goals);
  return field.costs;
}
