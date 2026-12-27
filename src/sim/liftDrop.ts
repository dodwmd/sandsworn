import { fromInt } from "./fixed";
import { tilesOfEntity, type Footprint } from "./footprints";
import { cargoOf, NOT_CARRIED } from "./liftCargo";
import { findNearestFree } from "./nearestFree";
import type { World } from "./world";

function occupiedOnGround(
  world: World,
  footprints: readonly Footprint[],
  fliers: readonly boolean[],
): Set<number> {
  const { store, grid } = world;
  const tiles = new Set<number>();
  for (const id of store.alive()) {
    if (store.carriedBy[id] !== NOT_CARRIED || fliers[store.def[id]]) continue;
    for (const { x, y } of tilesOfEntity(world, footprints, id)) tiles.add(grid.idx(x, y));
  }
  return tiles;
}

function setDown(world: World, cargo: number, x: number, y: number): void {
  const { store } = world;
  store.carriedBy[cargo] = NOT_CARRIED;
  store.x[cargo] = fromInt(x);
  store.y[cargo] = fromInt(y);
  world.events.push({ type: "unitDropped", id: cargo, x, y });
}

export function dropCargo(
  world: World,
  ground: { footprints: readonly Footprint[]; fliers: readonly boolean[] },
  lifter: number,
): void {
  const { store, grid } = world;
  const occupied = occupiedOnGround(world, ground.footprints, ground.fliers);
  const target = { x: store.destX[lifter], y: store.destY[lifter] };
  const reach = Math.max(grid.width, grid.height);
  for (const cargo of cargoOf(world, lifter)) {
    const cell = findNearestFree(grid, target, (x, y) => occupied.has(grid.idx(x, y)), reach);
    if (!cell) continue;
    occupied.add(grid.idx(cell.x, cell.y));
    setDown(world, cargo, cell.x, cell.y);
  }
}
