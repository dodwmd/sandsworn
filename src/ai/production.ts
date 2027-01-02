import { availableSupplies } from "./budget";
import { unitQueueLength } from "./queueRoom";
import type { AiCommand, AiSnapshot, EnemyConfig, OwnedStructure } from "./types";

function shortestQueue(snapshot: AiSnapshot, producerDefs: string[]): OwnedStructure | undefined {
  const producers = snapshot.structures.filter(
    (s) => producerDefs.includes(s.defId) && unitQueueLength(snapshot, s.id) < snapshot.queueLimit,
  );
  return producers.reduce<OwnedStructure | undefined>(
    (best, s) =>
      best === undefined || unitQueueLength(snapshot, s.id) < unitQueueLength(snapshot, best.id)
        ? s
        : best,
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
