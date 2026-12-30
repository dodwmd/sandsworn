import { EntityKind } from "./defs";
import { tileOf } from "./entityTile";
import type { World } from "./world";

function isInsideHomeOf(world: World, seat: number, entity: number): boolean {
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

function isHostileRealSeatPair(attackerSeat: number, victimSeat: number): boolean {
  return attackerSeat >= 0 && victimSeat >= 0 && attackerSeat !== victimSeat;
}

/**
 * Latches the victim's seat when another real seat damages it anywhere, except where the damage
 * lands inside the attacker's own home: raiders and scouts shot at the other side's base do not
 * count as the other side attacking. Neutral parties never latch.
 */
export function noteEngagement(world: World, attacker: number, victim: number): void {
  const { store, battle } = world;
  const attackerSeat = store.owner[attacker];
  const victimSeat = store.owner[victim];
  if (!isHostileRealSeatPair(attackerSeat, victimSeat)) return;
  if (battle.engaged[victimSeat] === 1) return;
  if (isInsideHomeOf(world, attackerSeat, victim)) return;
  battle.engaged[victimSeat] = 1;
}
