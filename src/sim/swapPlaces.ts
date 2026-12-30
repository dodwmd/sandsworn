import type { Occupancy } from "./avoidance";
import { toInt } from "./fixed";
import type { World } from "./world";

export function swapPlaces(world: World, occupancy: Occupancy, mover: number, other: number): void {
  const { store } = world;
  const moverTile = { x: toInt(store.x[mover]), y: toInt(store.y[mover]) };
  const otherTile = { x: toInt(store.x[other]), y: toInt(store.y[other]) };
  [store.x[mover], store.x[other]] = [store.x[other], store.x[mover]];
  [store.y[mover], store.y[other]] = [store.y[other], store.y[mover]];
  occupancy.claim(mover, otherTile.x, otherTile.y);
  occupancy.claim(other, moverTile.x, moverTile.y);
}
