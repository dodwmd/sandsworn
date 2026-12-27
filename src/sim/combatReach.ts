import { footprintBox } from "./footprintBox";
import type { CombatTable } from "./combatTable";
import type { World } from "./world";

function axisGap(point: number, low: number, high: number): number {
  return Math.max(low - point, 0, point - high);
}

export function centreOf(world: World, table: CombatTable, id: number): { x: number; y: number } {
  const box = footprintBox(world, table, id);
  return { x: box.centreX, y: box.centreY };
}

export function gapSquared(
  world: World,
  table: CombatTable,
  attacker: number,
  target: number,
): number {
  const from = footprintBox(world, table, attacker);
  const to = footprintBox(world, table, target);
  const dx = axisGap(from.centreX, to.left, to.right);
  const dy = axisGap(from.centreY, to.top, to.bottom);
  return dx * dx + dy * dy;
}
