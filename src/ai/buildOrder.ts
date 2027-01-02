import { availableSupplies } from "./budget";
import { countById, takeOne } from "./counts";
import { structureQueueHasRoom } from "./queueRoom";
import type { AiCommand, AiSnapshot, EnemyConfig } from "./types";

function isBlocked(
  entry: string,
  snapshot: AiSnapshot,
  config: EnemyConfig,
  skipped: Set<string>,
): boolean {
  if (snapshot.unplaceableStructures.includes(entry)) return true;
  const requires = config.structures.find((s) => s.id === entry)?.requires ?? [];
  return requires.some((id) => skipped.has(id));
}

export function missingEntries(snapshot: AiSnapshot, config: EnemyConfig): string[] {
  const have = countById([
    ...snapshot.structures.map((s) => s.defId),
    ...snapshot.pendingStructures.map((s) => s.defId),
  ]);
  return config.buildOrder.filter((id) => !takeOne(have, id));
}

function unsatisfiedEntry(snapshot: AiSnapshot, config: EnemyConfig): string | undefined {
  const skipped = new Set<string>();
  return missingEntries(snapshot, config).find((id) => {
    if (!isBlocked(id, snapshot, config, skipped)) return true;
    skipped.add(id);
    return false;
  });
}

export function isBuildOrderDone(snapshot: AiSnapshot, config: EnemyConfig): boolean {
  return unsatisfiedEntry(snapshot, config) === undefined;
}

export function ownsAll(snapshot: AiSnapshot, defIds: readonly string[]): boolean {
  const owned = new Set(snapshot.structures.map((s) => s.defId));
  return defIds.every((id) => owned.has(id));
}

export function planBuildOrder(snapshot: AiSnapshot, config: EnemyConfig): AiCommand[] {
  const entry = unsatisfiedEntry(snapshot, config);
  const def = config.structures.find((s) => s.id === entry);
  if (entry === undefined || def === undefined || availableSupplies(snapshot) < def.cost) return [];
  if (!ownsAll(snapshot, def.requires) || !structureQueueHasRoom(snapshot)) return [];
  return [{ type: "queueStructure", player: snapshot.player, structureId: entry }];
}

export function planPlacements(snapshot: AiSnapshot): AiCommand[] {
  return snapshot.readyStructures.flatMap(({ id, defId }) => {
    const site = snapshot.placementSites[id];
    if (site === undefined) return [];
    return [
      { type: "placeStructure", player: snapshot.player, structureId: defId, x: site.x, y: site.y },
    ];
  });
}
