import { fromInt } from "../fixed";
import type { GroundView } from "../fliers";
import { tableFootprint } from "../footprints";
import { cargoOf, NOT_CARRIED } from "./liftCargo";
import { findNearestFree } from "../nearestFree";
import { groundTiles } from "../occupancy";
import type { World } from "../world";

function occupiedOnGround(world: World, ground: GroundView): Set<number> {
  return groundTiles(world, {
    isFlier: ground.isFlier,
    sizeOf: (id) => tableFootprint(world.store, ground.footprints, id),
  });
}

function setDown(world: World, cargo: number, x: number, y: number): void {
  const { store } = world;
  store.carriedBy[cargo] = NOT_CARRIED;
  store.x[cargo] = fromInt(x);
  store.y[cargo] = fromInt(y);
  world.events.push({ type: "unitDropped", id: cargo, x, y });
}

export function dropCargo(world: World, ground: GroundView, lifter: number): void {
  const { store, grid } = world;
  const occupied = occupiedOnGround(world, ground);
  const target = { x: store.destX[lifter], y: store.destY[lifter] };
  const reach = Math.max(grid.width, grid.height);
  for (const cargo of cargoOf(world, lifter)) {
    const cell = findNearestFree(grid, target, (x, y) => occupied.has(grid.idx(x, y)), reach);
    if (!cell) continue;
    occupied.add(grid.idx(cell.x, cell.y));
    setDown(world, cargo, cell.x, cell.y);
  }
}
