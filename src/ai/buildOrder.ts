import { countById, takeOne } from "./counts";
import type { AiCommand, AiSnapshot, EnemyConfig } from "./types";

function unsatisfiedEntry(snapshot: AiSnapshot, config: EnemyConfig): string | undefined {
  const have = countById([
    ...snapshot.structures.map((s) => s.defId),
    ...snapshot.pendingStructures,
  ]);
  return config.buildOrder.find((id) => !takeOne(have, id));
}

export function isBuildOrderDone(snapshot: AiSnapshot, config: EnemyConfig): boolean {
  return unsatisfiedEntry(snapshot, config) === undefined;
}

export function planBuildOrder(snapshot: AiSnapshot, config: EnemyConfig): AiCommand[] {
  const entry = unsatisfiedEntry(snapshot, config);
  const def = config.structures.find((s) => s.id === entry);
  if (entry === undefined || def === undefined || snapshot.supplies < def.cost) return [];
  const owned = new Set(snapshot.structures.map((s) => s.defId));
  if (!def.requires.every((id) => owned.has(id))) return [];
  return [{ type: "queueStructure", player: snapshot.player, structureId: entry }];
}

export function planPlacements(snapshot: AiSnapshot): AiCommand[] {
  return snapshot.readyStructures.flatMap((structureId) => {
    const site = snapshot.placementSites[structureId];
    if (site === undefined) return [];
    return [{ type: "placeStructure", player: snapshot.player, structureId, x: site.x, y: site.y }];
  });
}
