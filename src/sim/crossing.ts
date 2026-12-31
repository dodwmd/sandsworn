import { Stepping } from "./orderState";
import type { Point } from "./pathfinding";
import type { World } from "./world";

/**
 * Two units of one seat trading tiles: the mover steps onto the friend's tile while the friend
 * steps onto the mover's, each at its own speed. Occupancy rebuilds its claims from both steps
 * every tick and frees a tile only when no step covers it, so neither tile is free until both
 * units have arrived. An order given to the friend mid-crossing waits for its arrival (the step
 * is a ThenReplan), so the crossing always finishes first.
 */
export function beginCrossing(world: World, friend: number, moverTile: Point): void {
  world.paths.assign(friend, [moverTile]);
  world.store.stepping[friend] = Stepping.Moving;
}
