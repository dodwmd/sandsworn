import type { AiSnapshot } from "./types";

export function structureQueueHasRoom(snapshot: AiSnapshot): boolean {
  return snapshot.pendingStructures.length < snapshot.queueLimit;
}

export function unitQueueLength(snapshot: AiSnapshot, producerId: number): number {
  return snapshot.pendingUnits.filter((p) => p.producerId === producerId).length;
}
