import { toInt } from "./fixed";
import type { World } from "./world";
import { WyrmState } from "./wyrmMove";
import { chebyshev } from "./wyrmPrey";

const SILENT = 0;
const WARNED = 1;

export function humanOwners(world: World): ReadonlySet<number> {
  return new Set(world.players.filter((player) => !player.isAI).map((player) => player.id));
}

function hasAssetWithin(
  world: World,
  wyrm: number,
  range: number,
  owners: ReadonlySet<number>,
): boolean {
  for (const id of world.store.alive()) {
    if (owners.has(world.store.owner[id]) && chebyshev(world, wyrm, id) <= range) return true;
  }
  return false;
}

export function warnOfHunt(
  world: World,
  wyrm: number,
  range: number,
  owners: ReadonlySet<number>,
): void {
  const { store, events } = world;
  const threatening =
    store.state[wyrm] === WyrmState.Hunt && hasAssetWithin(world, wyrm, range, owners);
  if (threatening && store.timer[wyrm] === SILENT) {
    events.push({ type: "wyrmWarning", x: toInt(store.x[wyrm]), y: toInt(store.y[wyrm]) });
  }
  store.timer[wyrm] = threatening ? WARNED : SILENT;
}
