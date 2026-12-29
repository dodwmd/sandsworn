import { Order, Stepping } from "./orderState";
import type { World } from "./world";

export const NOT_CARRIED = -1;

export function cargoOf(world: World, lifter: number): number[] {
  const { store } = world;
  return [...store.alive()].filter((id) => store.carriedBy[id] === lifter);
}

export function attachCargo(world: World, lifter: number, cargo: number): void {
  world.store.carriedBy[cargo] = lifter;
  world.events.push({ type: "unitLifted", id: cargo, lifterId: lifter });
}

export function holdCargo(world: World, lifter: number): void {
  const { store, paths } = world;
  for (const id of cargoOf(world, lifter)) {
    store.x[id] = store.x[lifter];
    store.y[id] = store.y[lifter];
    if (store.order[id] !== Order.Hold) store.order[id] = Order.Idle;
    store.stepping[id] = Stepping.Idle;
    paths.clear(id);
  }
}
