import { availableSupplies } from "./budget";
import { isBuildOrderDone } from "./buildOrder";
import { isGateOpen } from "./gate";
import type { AiCommand, AiMemory, AiSnapshot, EnemyConfig } from "./types";

type StructureEntry = EnemyConfig["structures"][number];

function countOf(snapshot: AiSnapshot, structureId: string): number {
  const owned = snapshot.structures.filter((s) => s.defId === structureId).length;
  return owned + snapshot.pendingStructures.filter((s) => s.defId === structureId).length;
}

function canQueue(snapshot: AiSnapshot, config: EnemyConfig, def: StructureEntry): boolean {
  const supplies = availableSupplies(snapshot);
  const owned = new Set(snapshot.structures.map((s) => s.defId));
  return (
    isBuildOrderDone(snapshot, config) &&
    supplies > config.surplus.bankThreshold &&
    supplies >= def.cost &&
    def.requires.every((id) => owned.has(id)) &&
    !snapshot.unplaceableStructures.includes(def.id)
  );
}

export function planDefence(
  snapshot: AiSnapshot,
  config: EnemyConfig,
  memory: AiMemory,
): AiCommand[] {
  const defence = config.restraint?.defence;
  const def = config.structures.find((s) => s.id === defence?.structure);
  if (defence === undefined || def === undefined || isGateOpen(config, memory)) return [];
  if (countOf(snapshot, def.id) >= defence.max || !canQueue(snapshot, config, def)) return [];
  return [{ type: "queueStructure", player: snapshot.player, structureId: def.id }];
}
