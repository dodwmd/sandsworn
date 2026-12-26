import { toInt } from "./fixed";
import type { Fog } from "./fog";
import type { World } from "./world";

export function visibleEntityIds(world: World, fog: Fog, player: number): Int32Array {
  const { store } = world;
  const ids: number[] = [];
  for (const id of store.alive()) {
    const own = store.owner[id] === player;
    if (own || fog.isVisible(player, toInt(store.x[id]), toInt(store.y[id]))) ids.push(id);
  }
  return Int32Array.from(ids);
}

export function fogVis(fog: Fog, player: number): Uint8Array<ArrayBuffer> {
  return fog.snapshotGrid(player);
}
