import { toInt } from "./fixed";
import type { Fog } from "./fog";
import type { World } from "./world";

export interface Footprint {
  readonly w: number;
  readonly h: number;
}

interface Anchor {
  readonly x: number;
  readonly y: number;
}

export type FootprintOf = (id: number) => Footprint;

function anyTileVisible(fog: Fog, player: number, anchor: Anchor, size: Footprint): boolean {
  for (let dy = 0; dy < size.h; dy++) {
    for (let dx = 0; dx < size.w; dx++) {
      if (fog.isVisible(player, anchor.x + dx, anchor.y + dy)) return true;
    }
  }
  return false;
}

export function visibleEntityIds(
  world: World,
  fog: Fog,
  player: number,
  footprintOf: FootprintOf,
): Int32Array {
  const { store } = world;
  const ids: number[] = [];
  for (const id of store.alive()) {
    const own = store.owner[id] === player;
    if (
      own ||
      anyTileVisible(fog, player, { x: toInt(store.x[id]), y: toInt(store.y[id]) }, footprintOf(id))
    ) {
      ids.push(id);
    }
  }
  return Int32Array.from(ids);
}
