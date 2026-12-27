import { ONE } from "./fixed";
import type { CombatTable } from "./combatTable";
import type { World } from "./world";

const HALF = ONE >> 1;

function axisGap(point: number, low: number, high: number): number {
  return Math.max(low - point, 0, point - high);
}

export function centreOf(world: World, table: CombatTable, id: number): { x: number; y: number } {
  const { store } = world;
  const def = store.def[id];
  return {
    x: store.x[id] + table.width[def] * HALF,
    y: store.y[id] + table.height[def] * HALF,
  };
}

export function gapSquared(
  world: World,
  table: CombatTable,
  attacker: number,
  target: number,
): number {
  const { store } = world;
  const from = centreOf(world, table, attacker);
  const targetDef = store.def[target];
  const dx = axisGap(from.x, store.x[target], store.x[target] + table.width[targetDef] * ONE);
  const dy = axisGap(from.y, store.y[target], store.y[target] + table.height[targetDef] * ONE);
  return dx * dx + dy * dy;
}
