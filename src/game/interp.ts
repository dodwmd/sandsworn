import type { SnapshotMessage } from "./protocol";

export interface Position {
  readonly x: number;
  readonly y: number;
}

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

/**
 * Holds the latest two snapshots. Entities present in both are interpolated;
 * entities only in the latest snapshot snap to their position; entities only
 * in the previous snapshot are hidden.
 */
export class SnapshotBuffer {
  private previous: Map<number, Position> | undefined;
  private latest: Map<number, Position> | undefined;
  private latestTick = -Infinity;

  push(snapshot: SnapshotMessage): void {
    if (snapshot.tick <= this.latestTick) return;
    this.previous = this.latest;
    this.latest = positionsById(snapshot);
    this.latestTick = snapshot.tick;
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
