import { EntityKind } from "./defs";
import { HarvestState } from "./harvestState";
import { footprintAt, tilesOfEntity, type Footprint } from "./footprints";
import type { Point } from "./pathfinding";
import { REACH, tileOf } from "./economySearch";
import type { World } from "./world";

function squaredDistance(a: Point, b: Point): number {
  return (a.x - b.x) ** 2 + (a.y - b.y) ** 2;
}

function keyOf(world: World, tile: Point): number {
  return world.grid.idx(tile.x, tile.y);
}

export function touchesFootprint(tile: Point, origin: Point, size: Footprint): boolean {
  return (
    tile.x >= origin.x - REACH &&
    tile.y >= origin.y - REACH &&
    tile.x < origin.x + size.w + REACH &&
    tile.y < origin.y + size.h + REACH
  );
}

function ringAround(world: World, origin: Point, size: Footprint): Point[] {
  const ring: Point[] = [];
  for (let y = origin.y - REACH; y < origin.y + size.h + REACH; y++) {
    for (let x = origin.x - REACH; x < origin.x + size.w + REACH; x++) {
      const tile = { x, y };
      const inside =
        x >= origin.x && x < origin.x + size.w && y >= origin.y && y < origin.y + size.h;
      if (!inside && world.grid.inBounds(x, y)) ring.push(tile);
    }
  }
  return ring;
}

function tilesHeldBy(
  world: World,
  footprints: readonly Footprint[],
  harvester: number,
  kind: number,
): Set<number> {
  const held = new Set<number>();
  for (const id of world.store.alive()) {
    if (id === harvester || world.store.kind[id] !== kind) continue;
    for (const tile of tilesOfEntity(world, footprints, id)) held.add(keyOf(world, tile));
  }
  return held;
}

function claimedDocks(world: World, harvester: number): Set<number> {
  const { store } = world;
  const claimed = new Set<number>();
  for (const id of store.alive()) {
    if (id === harvester || store.state[id] !== HarvestState.ToRefinery) continue;
    claimed.add(keyOf(world, { x: store.destX[id], y: store.destY[id] }));
  }
  return claimed;
}

function nearestTo(candidates: readonly Point[], from: Point): Point | null {
  let best: Point | null = null;
  let bestDistance = Infinity;
  for (const tile of candidates) {
    const distance = squaredDistance(tile, from);
    if (distance < bestDistance) {
      best = tile;
      bestDistance = distance;
    }
  }
  return best;
}

export function dockTileFor(
  world: World,
  footprints: readonly Footprint[],
  harvester: number,
  refinery: number,
): Point | null {
  const size = footprintAt(footprints, world.store.def[refinery]);
  const ring = ringAround(world, tileOf(world, refinery), size);
  const structures = tilesHeldBy(world, footprints, harvester, EntityKind.structure);
  const reachable = ring.filter((tile) => !structures.has(keyOf(world, tile)));
  const units = tilesHeldBy(world, footprints, harvester, EntityKind.unit);
  const claimed = claimedDocks(world, harvester);
  const free = reachable.filter((tile) => {
    const key = keyOf(world, tile);
    return !units.has(key) && !claimed.has(key);
  });
  const from = tileOf(world, harvester);
  return nearestTo(free, from) ?? nearestTo(reachable, from);
}
