import { footprintBox } from "./footprintBox";
import type { CombatTable } from "./combatTable";
import type { SpatialHash } from "./spatial";
import type { World } from "./world";

interface Centre {
  readonly x: number;
  readonly y: number;
}

export function indexTarget(
  index: SpatialHash,
  world: World,
  table: CombatTable,
  id: number,
): void {
  const box = footprintBox(world, table, id);
  index.insert(id, box.centreX, box.centreY);
}

export function candidatesInReach(
  index: SpatialHash,
  attackerCentre: Centre,
  reach: number,
  slack: number,
): number[] {
  return index.query(attackerCentre.x, attackerCentre.y, reach + slack);
}
