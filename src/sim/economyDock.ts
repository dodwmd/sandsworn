import { EntityKind } from "./defs";
import { HarvestState } from "./harvestState";
import { footprintAt, tilesOfEntity, type Footprint } from "./footprints";
import type { Point } from "./pathfinding";
import { REACH, squaredDistance, tileOf } from "./economySearch";
import { harvesterSpecAt, type EconomyTables } from "./economyTables";
import { GIVE_UP, WAIT, type Choice } from "./harvestChoice";
import type { ReachView } from "./reachView";
import type { World } from "./world";

export interface DockContext {
  readonly world: World;
  readonly tables: EconomyTables;
  readonly footprints: readonly Footprint[];
  readonly view: ReachView;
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

function surroundings(world: World, origin: Point, size: Footprint): Point[] {
  const tiles: Point[] = [];
  for (let y = origin.y - REACH; y < origin.y + size.h + REACH; y++) {
    for (let x = origin.x - REACH; x < origin.x + size.w + REACH; x++) {
      if (world.grid.inBounds(x, y)) tiles.push({ x, y });
    }
  }
  return tiles;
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

function claimedDocks({ world, tables }: DockContext, harvester: number): Set<number> {
  const { store } = world;
  const claimed = new Set<number>();
  for (const id of store.alive()) {
    if (id === harvester || store.state[id] !== HarvestState.ToRefinery) continue;
    if (!harvesterSpecAt(tables, store.def[id])) continue;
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

export function dockChoice(
  context: DockContext,
  harvester: number,
  refinery: number,
  failed: readonly number[],
): Choice {
  const { world, footprints, view } = context;
  const size = footprintAt(footprints, world.store.def[refinery]);
  const surround = surroundings(world, tileOf(world, refinery), size);
  const structures = tilesHeldBy(world, footprints, harvester, EntityKind.structure);
  const ring = surround.filter((tile) => !structures.has(keyOf(world, tile)));
  if (!view.canReach(harvester, ring, "structures")) return GIVE_UP;
  const units = tilesHeldBy(world, footprints, harvester, EntityKind.unit);
  const claimed = claimedDocks(context, harvester);
  const free = ring.filter((tile) => {
    const key = keyOf(world, tile);
    return !units.has(key) && !claimed.has(key) && !failed.includes(key);
  });
  const reachable = free.filter((tile) => view.canReach(harvester, [tile], "now"));
  const target = nearestTo(reachable, tileOf(world, harvester));
  return target ? { kind: "go", target } : WAIT;
}
