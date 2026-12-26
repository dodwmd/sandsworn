import { availableSupplies } from "./budget";
import type { AiCommand, AiSnapshot, EnemyConfig } from "./types";

export function planUnitQueue(
  snapshot: AiSnapshot,
  config: EnemyConfig,
  unitId: string,
): AiCommand[] {
  const unit = config.units.find((u) => u.id === unitId);
  if (unit === undefined || availableSupplies(snapshot, config) < unit.cost) return [];
  const producerDefs = config.structures
    .filter((s) => s.produces.includes(unitId))
    .map((s) => s.id);
  const producer = snapshot.structures.find((s) => producerDefs.includes(s.defId));
  if (producer === undefined) return [];
  return [{ type: "queueUnit", player: snapshot.player, producerId: producer.id, unitId }];
}
