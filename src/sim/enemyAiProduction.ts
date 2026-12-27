import type { PendingItem, Point } from "../ai/types";
import type { DefLookup } from "./defs";
import { placementArea } from "./enemyAiArea";
import type { AiView } from "./enemyAiView";
import { findPlacementSite } from "./enemyAiSites";
import { STRUCTURE_QUEUE, type QueueItem } from "./production-state";
import { isLiveItem } from "./production-sweep";
import type { World } from "./world";

export interface ReadyStructure {
  id: number;
  defId: string;
}

export interface ProductionView {
  pendingStructures: PendingItem[];
  pendingUnits: PendingItem[];
  readyStructures: ReadyStructure[];
}

function liveItemsOf(world: World, player: number): QueueItem[] {
  return world.production.items.filter((item) => item.player === player && isLiveItem(world, item));
}

function pendingOf(item: QueueItem, defId: string): PendingItem {
  return { id: item.id, defId, remaining: item.cost - item.spent };
}

export function productionOf(world: World, defs: DefLookup, player: number): ProductionView {
  const items = liveItemsOf(world, player);
  const structureItems = items.filter((item) => item.producerId === STRUCTURE_QUEUE);
  const unitItems = items.filter((item) => item.producerId !== STRUCTURE_QUEUE);
  const named = structureItems.flatMap((item) => {
    const def = defs.structureAt(item.index);
    return def === undefined ? [] : [{ item, defId: def.id }];
  });
  return {
    pendingStructures: named.map(({ item, defId }) => pendingOf(item, defId)),
    pendingUnits: unitItems.flatMap((item) => {
      const def = defs.unitAt(item.index);
      return def === undefined ? [] : [pendingOf(item, def.id)];
    }),
    readyStructures: named
      .filter(({ item }) => item.ready)
      .map(({ item, defId }) => ({ id: item.id, defId })),
  };
}

export function placementSitesFor(
  view: AiView,
  player: number,
  ready: readonly ReadyStructure[],
  near: Point,
): Partial<Record<number, Point>> {
  const sites: Partial<Record<number, Point>> = {};
  const open = placementArea(view, player);
  for (const { id, defId } of ready) {
    const footprint = view.defs.structure(defId)?.def.footprint;
    const site = footprint && findPlacementSite(view.world, open, footprint, near);
    if (!site) continue;
    sites[id] = site;
    for (let dy = 0; dy < footprint.h; dy++) {
      for (let dx = 0; dx < footprint.w; dx++) {
        open.delete(view.world.grid.idx(site.x + dx, site.y + dy));
      }
    }
  }
  return sites;
}
