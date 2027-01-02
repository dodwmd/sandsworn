import type { SnapshotMessage } from "./protocol";

export function carriedCount(snapshot: SnapshotMessage, lifterId: number): number {
  return snapshot.entities.carriedBy.reduce((count, by) => count + (by === lifterId ? 1 : 0), 0);
}
