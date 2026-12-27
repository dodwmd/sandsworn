import type { Point } from "./pathfinding";

export class PathStore {
  private readonly tiles = new Map<number, Int32Array>();
  private readonly cursor: Int32Array;

  constructor(
    capacity: number,
    private readonly width: number,
  ) {
    this.cursor = new Int32Array(capacity);
  }

  assign(id: number, steps: readonly Point[]): void {
    this.tiles.set(
      id,
      Int32Array.from(steps, (step) => step.y * this.width + step.x),
    );
    this.cursor[id] = 0;
  }

  prepend(id: number, step: Point): void {
    const path = this.tiles.get(id);
    if (!path) throw new Error(`entity ${String(id)} has no path`);
    const rest = path.subarray(this.cursor[id]);
    const head = Int32Array.of(step.y * this.width + step.x);
    this.tiles.set(id, Int32Array.from([...head, ...rest]));
    this.cursor[id] = 0;
  }

  has(id: number): boolean {
    return this.tiles.has(id);
  }

  exhausted(id: number): boolean {
    return this.cursor[id] >= (this.tiles.get(id)?.length ?? 0);
  }

  next(id: number): Point {
    const path = this.tiles.get(id);
    if (!path) throw new Error(`entity ${String(id)} has no path`);
    if (this.cursor[id] >= path.length)
      throw new Error(`path of entity ${String(id)} is exhausted`);
    const index = path[this.cursor[id]];
    return { x: index % this.width, y: Math.floor(index / this.width) };
  }

  advance(id: number): void {
    this.cursor[id]++;
  }

  cursorOf(id: number): number {
    return this.cursor[id];
  }

  entriesByAscendingId(): [number, Int32Array][] {
    return [...this.tiles].sort(([first], [second]) => first - second);
  }

  clear(id: number): void {
    this.tiles.delete(id);
    this.cursor[id] = 0;
  }
}
