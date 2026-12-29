import { toInt } from "./fixed";
import { anyTileIn } from "./footprintTiles";
import type { Fog } from "./fog";
import type { Footprint } from "./footprints";
import type { World } from "./world";

interface Anchor {
  readonly x: number;
  readonly y: number;
}

export type FootprintOf = (id: number) => Footprint;

function anyTileVisible(fog: Fog, player: number, anchor: Anchor, size: Footprint): boolean {
  return anyTileIn({ ...anchor, ...size }, (x, y) => fog.isVisible(player, x, y));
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
