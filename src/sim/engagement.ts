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
 * Latches both seats of a hit that lands at home: on a structure of the victim, or within
 * HOME_RADIUS of a structure of the victim or of the attacker.
 */
export function noteEngagement(world: World, attacker: number, victim: number): void {
  const { store } = world;
  const victimSeat = store.owner[victim];
  const attackerSeat = store.owner[attacker];
  const onStructure = store.kind[victim] === EntityKind.structure;
  latch(world, victimSeat, () => onStructure || isNearStructureOf(world, victimSeat, victim));
  latch(world, attackerSeat, () => isNearStructureOf(world, attackerSeat, victim));
}
