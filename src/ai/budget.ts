import type { AiSnapshot } from "./types";

export function availableSupplies(snapshot: AiSnapshot): number {
  const pending = [...snapshot.pendingStructures, ...snapshot.pendingUnits];
  return pending.reduce((left, item) => left - item.remaining, snapshot.supplies);
}
