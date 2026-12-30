import type { Point } from "./pathfinding";
import { Stepping } from "./orderState";
import type { World } from "./world";

/** The friend walks into the mover's tile at its own speed; its order stays idle. */
export function sendFriendTo(world: World, friend: number, to: Point): void {
  world.paths.assign(friend, [to]);
  world.store.stepping[friend] = Stepping.Moving;
}
