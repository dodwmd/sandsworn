import { EntityKind } from "./defs";
import type { World } from "./world";

export function structureCounts(world: World): Int32Array {
  const { store, players } = world;
  const counts = new Int32Array(players.length);
  for (const id of store.alive()) {
    const owner = store.owner[id];
    if (store.kind[id] === EntityKind.structure && owner >= 0 && owner < counts.length) {
      counts[owner]++;
    }
  }
  return counts;
}
