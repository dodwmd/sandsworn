import { HOME_RADIUS } from "./battle";
import { EntityKind } from "./defs";
import { tileOf } from "./entityTile";
import type { World } from "./world";

function isNearStructureOf(world: World, seat: number, entity: number): boolean {
  const { store } = world;
  const at = tileOf(world, entity);
  for (const id of store.alive()) {
    if (store.kind[id] !== EntityKind.structure || store.owner[id] !== seat) continue;
    const home = tileOf(world, id);
    if (Math.max(Math.abs(home.x - at.x), Math.abs(home.y - at.y)) <= HOME_RADIUS) return true;
  }
  return false;
}

function latch(world: World, seat: number, isHome: () => boolean): void {
  const { engaged } = world.battle;
  if (seat < 0 || seat >= engaged.length || engaged[seat] === 1) return;
  if (isHome()) engaged[seat] = 1;
}

/**
 * Latches each seat whose home the hit lands at: the victim's when the target is within
 * HOME_RADIUS of one of its structures (a structure always is), the attacker's likewise.
 */
export function noteEngagement(world: World, attacker: number, victim: number): void {
  const { store } = world;
  const victimSeat = store.owner[victim];
  const attackerSeat = store.owner[attacker];
  latch(world, victimSeat, () => isNearStructureOf(world, victimSeat, victim));
  latch(world, attackerSeat, () => isNearStructureOf(world, attackerSeat, victim));
}
