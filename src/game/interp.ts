import type { SnapshotMessage } from "./protocol";

export interface Position {
  readonly x: number;
  readonly y: number;
}

export interface FrameView {
  readonly positions: ReadonlyMap<number, Position>;
  readonly moving: ReadonlySet<number>;
}

export const MOVED_EPSILON_TILES = 1 / 1024;

function clamp01(value: number): number {
  return Math.min(1, Math.max(0, value));
}

function positionsById(snapshot: SnapshotMessage): Map<number, Position> {
  const { id, x, y } = snapshot.entities;
  const positions = new Map<number, Position>();
  id.forEach((entityId, index) => {
    positions.set(entityId, { x: x[index] ?? 0, y: y[index] ?? 0 });
  });
  return positions;
}

function lerp(from: number, to: number, alpha: number): number {
  return from + (to - from) * alpha;
}

function movedIds(
  previous: ReadonlyMap<number, Position> | undefined,
  latest: ReadonlyMap<number, Position>,
): Set<number> {
  const moved = new Set<number>();
  for (const [entityId, to] of latest) {
    const from = previous?.get(entityId);
    if (from && Math.hypot(to.x - from.x, to.y - from.y) > MOVED_EPSILON_TILES) moved.add(entityId);
  }
  return moved;
}

/**
 * Holds the latest two snapshots. Entities present in both are interpolated;
 * entities only in the latest snapshot snap to their position; entities only
 * in the previous snapshot are hidden.
 */
export class SnapshotBuffer {
  private previous: Map<number, Position> | undefined;
  private latest: Map<number, Position> | undefined;
  private latestTick = -Infinity;
  private moving = new Set<number>();

  push(snapshot: SnapshotMessage): void {
    if (snapshot.tick <= this.latestTick) return;
    this.previous = this.latest;
    const latestPositions = positionsById(snapshot);
    this.latest = latestPositions;
    this.latestTick = snapshot.tick;
    this.moving = movedIds(this.previous, latestPositions);
  }

  view(alpha: number): FrameView {
    return { positions: this.sample(alpha), moving: this.moving };
  }

  sample(alpha: number): Map<number, Position> {
    const t = clamp01(alpha);
    const result = new Map<number, Position>();
    for (const [entityId, to] of this.latest ?? []) {
      const from = this.previous?.get(entityId);
      result.set(entityId, from ? { x: lerp(from.x, to.x, t), y: lerp(from.y, to.y, t) } : to);
    }
    return result;
  }
}
