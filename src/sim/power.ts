import { EntityKind, type DefLookup } from "./defs";
import type { Player, World } from "./world";

export function hasLowPower(player: Player): boolean {
  return player.powerUsed > player.powerProduced;
}

export function updatePower(world: World, defs: DefLookup): void {
  const produced = new Map<number, number>();
  const used = new Map<number, number>();
  const { store } = world;
  for (const id of store.alive()) {
    if (store.kind[id] !== EntityKind.structure) continue;
    const power = defs.structureAt(store.def[id])?.power ?? 0;
    const side = power >= 0 ? produced : used;
    side.set(store.owner[id], (side.get(store.owner[id]) ?? 0) + Math.abs(power));
  }
  for (const player of world.players) {
    player.powerProduced = produced.get(player.id) ?? 0;
    player.powerUsed = used.get(player.id) ?? 0;
  }
}
