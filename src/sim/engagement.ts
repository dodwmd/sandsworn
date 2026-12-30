import { EntityKind } from "./defs";
import { tileOf } from "./entityTile";
import type { World } from "./world";

function isAtHomeOf(world: World, seat: number, entity: number): boolean {
  const { store, battle } = world;
  const at = tileOf(world, entity);
  for (const id of store.alive()) {
    if (store.kind[id] !== EntityKind.structure || store.owner[id] !== seat) continue;
    const home = tileOf(world, id);
    if (Math.max(Math.abs(home.x - at.x), Math.abs(home.y - at.y)) <= battle.homeRadius) {
      return true;
    }
  }
  return false;
}

/**
 * Latches the victim's seat when another seat deals damage at its home: to one of its structures
 * or to one of its units within the home radius of its structures. Neutral parties and damage
 * taken by the attacker's side never latch.
 */
export function noteEngagement(world: World, attacker: number, victim: number): void {
  const { store, battle } = world;
  const attackerSeat = store.owner[attacker];
  const victimSeat = store.owner[victim];
  const real = attackerSeat >= 0 && victimSeat >= 0 && attackerSeat !== victimSeat;
  if (!real || victimSeat >= battle.engaged.length || battle.engaged[victimSeat] === 1) return;
  if (isAtHomeOf(world, victimSeat, victim)) battle.engaged[victimSeat] = 1;
}
