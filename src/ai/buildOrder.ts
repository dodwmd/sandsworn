import { availableSupplies } from "./budget";
import { countById, takeOne } from "./counts";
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

function unsatisfiedEntry(snapshot: AiSnapshot, config: EnemyConfig): string | undefined {
  const have = countById([
    ...snapshot.structures.map((s) => s.defId),
    ...snapshot.pendingStructures.map((s) => s.defId),
  ]);
  const skipped = new Set<string>();
  return config.buildOrder.find((id) => {
    if (takeOne(have, id)) return false;
    if (!isBlocked(id, snapshot, config, skipped)) return true;
    skipped.add(id);
    return false;
  });
}

export function isBuildOrderDone(snapshot: AiSnapshot, config: EnemyConfig): boolean {
  return unsatisfiedEntry(snapshot, config) === undefined;
}

export function planBuildOrder(snapshot: AiSnapshot, config: EnemyConfig): AiCommand[] {
  const entry = unsatisfiedEntry(snapshot, config);
  const def = config.structures.find((s) => s.id === entry);
  if (entry === undefined || def === undefined || availableSupplies(snapshot) < def.cost) return [];
  const owned = new Set(snapshot.structures.map((s) => s.defId));
  if (!def.requires.every((id) => owned.has(id))) return [];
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
