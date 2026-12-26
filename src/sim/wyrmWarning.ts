import { EntityKind } from "./defs";
import { toInt } from "./fixed";
import type { World } from "./world";
import { WyrmState } from "./wyrmMove";
import { chebyshev } from "./wyrmPrey";

const SILENT = 0;
const WARNED = 1;

function isPlayerAsset(world: World, id: number): boolean {
  const { store, players } = world;
  const isAsset = store.kind[id] === EntityKind.unit || store.kind[id] === EntityKind.structure;
  return isAsset && players.some((player) => player.id === store.owner[id] && !player.isAI);
}

function hasPlayerAssetWithin(world: World, wyrm: number, range: number): boolean {
  for (const id of world.store.alive()) {
    if (id !== wyrm && isPlayerAsset(world, id) && chebyshev(world, wyrm, id) <= range) return true;
  }
  return false;
}

export function warnOfHunt(world: World, wyrm: number, range: number): void {
  const { store, events } = world;
  const threatening =
    store.state[wyrm] === WyrmState.Hunt && hasPlayerAssetWithin(world, wyrm, range);
  if (threatening && store.timer[wyrm] === SILENT) {
    events.push({ type: "wyrmWarning", x: toInt(store.x[wyrm]), y: toInt(store.y[wyrm]) });
  }
  store.timer[wyrm] = threatening ? WARNED : SILENT;
}
