import { availableSupplies } from "./budget";
import type { AiCommand, AiSnapshot, EnemyConfig, OwnedStructure } from "./types";

function queueLength(snapshot: AiSnapshot, producerId: number): number {
  return snapshot.pendingUnits.filter((p) => p.producerId === producerId).length;
}

function shortestQueue(snapshot: AiSnapshot, producerDefs: string[]): OwnedStructure | undefined {
  const producers = snapshot.structures.filter((s) => producerDefs.includes(s.defId));
  return producers.reduce<OwnedStructure | undefined>(
    (best, s) =>
      best === undefined || queueLength(snapshot, s.id) < queueLength(snapshot, best.id) ? s : best,
    undefined,
  );
}

export function planUnitQueue(
  snapshot: AiSnapshot,
  config: EnemyConfig,
  unitId: string,
): AiCommand[] {
  const unit = config.units.find((u) => u.id === unitId);
  if (unit === undefined || availableSupplies(snapshot) < unit.cost) return [];
  const producerDefs = config.structures
    .filter((s) => s.produces.includes(unitId))
    .map((s) => s.id);
  const producer = shortestQueue(snapshot, producerDefs);
  if (producer === undefined) return [];
  return [{ type: "queueUnit", player: snapshot.player, producerId: producer.id, unitId }];
}
