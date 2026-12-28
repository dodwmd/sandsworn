import { ONE } from "./fixed";
import type { CombatTable } from "./combatTable";
import type { World } from "./world";

export interface FootprintBox {
  readonly left: number;
  readonly top: number;
  readonly right: number;
  readonly bottom: number;
  readonly centreX: number;
  readonly centreY: number;
}

export function footprintBox(world: World, table: CombatTable, id: number): FootprintBox {
  const { store } = world;
  const def = store.def[id];
  const left = store.x[id];
  const top = store.y[id];
  const right = left + table.width[def] * ONE;
  const bottom = top + table.height[def] * ONE;
  return { left, top, right, bottom, centreX: (left + right) / 2, centreY: (top + bottom) / 2 };
}
