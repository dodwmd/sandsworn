import type { PendingItem, Point } from "../ai/types";
import type { DefLookup } from "./defs";
import { placementArea } from "./enemyAiArea";
import type { AiView } from "./enemyAiView";
import { findPlacementSite } from "./enemyAiSites";
import type { Footprint } from "./footprints";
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

interface QueuedStructure {
  item: QueueItem;
  defId: string;
}

function queuedStructures(world: World, defs: DefLookup, player: number): QueuedStructure[] {
  return liveItemsOf(world, player)
    .filter((item) => item.producerId === STRUCTURE_QUEUE)
    .flatMap((item) => {
      const def = defs.structureAt(item.index);
      return def === undefined ? [] : [{ item, defId: def.id }];
    });
}

export function productionOf(world: World, defs: DefLookup, player: number): ProductionView {
  const named = queuedStructures(world, defs, player);
  const unitItems = liveItemsOf(world, player).filter(
    (item) => item.producerId !== STRUCTURE_QUEUE,
  );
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

export interface Placement {
  sites: Partial<Record<number, Point>>;
  unplaceable: string[];
}

function footprintOf(view: AiView, defId: string): Footprint | undefined {
  return view.defs.structure(defId)?.def.footprint;
}

function claim(view: AiView, open: Set<number>, footprint: Footprint, site: Point): void {
  for (let dy = 0; dy < footprint.h; dy++) {
    for (let dx = 0; dx < footprint.w; dx++) {
      open.delete(view.world.grid.idx(site.x + dx, site.y + dy));
    }
  }
}

export function placementFor(view: AiView, player: number, near: Point): Placement {
  const sites: Partial<Record<number, Point>> = {};
  const open = placementArea(view, player);
  for (const { item, defId } of queuedStructures(view.world, view.defs, player)) {
    const footprint = footprintOf(view, defId);
    const site = footprint && findPlacementSite(view.world, open, footprint, near);
    if (!site) continue;
    if (item.ready) sites[item.id] = site;
    claim(view, open, footprint, site);
  }
  const unplaceable = view.candidates.filter((defId) => {
    const footprint = footprintOf(view, defId);
    return !footprint || !findPlacementSite(view.world, open, footprint, near);
  });
  return { sites, unplaceable };
}
