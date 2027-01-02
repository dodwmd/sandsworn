import { toInt } from "../fixed";
import type { World } from "../world";
import { WyrmState } from "./wyrmMove";
import { chebyshev } from "./wyrmPrey";

const SILENT = 0;
const WARNED = 1;

export function humanOwners(world: World): ReadonlySet<number> {
  return new Set(world.players.filter((player) => !player.isAI).map((player) => player.id));
}

const NO_ASSET = -1;

function firstAssetWithin(
  world: World,
  wyrm: number,
  range: number,
  owners: ReadonlySet<number>,
): number {
  for (const id of world.store.alive()) {
    if (owners.has(world.store.owner[id]) && chebyshev(world, wyrm, id) <= range) return id;
  }
  return NO_ASSET;
}

export function warnOfHunt(
  world: World,
  wyrm: number,
  range: number,
  owners: ReadonlySet<number>,
): void {
  const { store, events } = world;
  const assetId =
    store.state[wyrm] === WyrmState.Hunt ? firstAssetWithin(world, wyrm, range, owners) : NO_ASSET;
  const threatening = assetId !== NO_ASSET;
  if (threatening && store.timer[wyrm] === SILENT) {
    events.push({
      type: "wyrmWarning",
      assetId,
      owner: store.owner[assetId],
      x: toInt(store.x[wyrm]),
      y: toInt(store.y[wyrm]),
    });
  }
  store.timer[wyrm] = threatening ? WARNED : SILENT;
}
