import type { Point } from "./pathfinding";

export class PathStore {
  private readonly tiles = new Map<number, Int32Array>();
  private readonly cursor: Int32Array;
  private readonly throughFriends = new Map<number, Set<number>>();
  private readonly crossingWith: Int32Array;

  constructor(
    capacity: number,
    private readonly width: number,
  ) {
    this.cursor = new Int32Array(capacity);
    this.crossingWith = new Int32Array(capacity);
  }

  assign(id: number, steps: readonly Point[], friendSteps: readonly Point[] = []): void {
    this.tiles.set(
      id,
      Int32Array.from(steps, (step) => step.y * this.width + step.x),
    );
    this.throughFriends.set(id, new Set(friendSteps.map((step) => step.y * this.width + step.x)));
    this.cursor[id] = 0;
  }

  /** True when the route was planned across an idle friend standing on this tile. */
  isPlannedThroughFriend(id: number, tile: Point): boolean {
    return this.throughFriends.get(id)?.has(tile.y * this.width + tile.x) ?? false;
  }

  link(first: number, second: number): void {
    this.crossingWith[first] = second + 1;
    this.crossingWith[second] = first + 1;
  }

  /** The unit this one is trading tiles with, or -1. */
  partnerOf(id: number): number {
    return this.crossingWith[id] - 1;
  }

  unlink(id: number): void {
    const partner = this.partnerOf(id);
    this.crossingWith[id] = 0;
    if (partner >= 0 && this.partnerOf(partner) === id) this.crossingWith[partner] = 0;
  }

  /** Planned-through-friend tiles of a path, ascending, for the world hash. */
  friendTilesOf(id: number): number[] {
    return [...(this.throughFriends.get(id) ?? [])].sort((a, b) => a - b);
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
    this.throughFriends.delete(id);
    this.unlink(id);
    this.cursor[id] = 0;
  }
}
