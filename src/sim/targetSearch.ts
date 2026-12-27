import { centreOf } from "./combatReach";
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
  const centre = centreOf(world, table, id);
  index.insert(id, centre.x, centre.y);
}

export function candidatesInReach(
  index: SpatialHash,
  attackerCentre: Centre,
  reach: number,
  slack: number,
): number[] {
  return index.query(attackerCentre.x, attackerCentre.y, reach + slack);
}
