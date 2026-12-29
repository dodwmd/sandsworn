import type { ProductionItemView } from "../ui/productionMenu";
import type { HudRecord } from "./protocol";

export const SLAB_ITEM_ID = "slab";

export function canAffordSlab(slabCost: number, hud: HudRecord): boolean {
  return hud.supplies - hud.committed >= slabCost;
}

export function slabItem(slabCost: number, hud: HudRecord): ProductionItemView {
  const base = { id: SLAB_ITEM_ID, name: "Concrete Slab", cost: slabCost, queued: 0 };
  return canAffordSlab(slabCost, hud) ? base : { ...base, reason: "Not enough glint" };
}
