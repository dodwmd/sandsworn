import { speedOfUnit } from "./speedLookup";
import { fromInt } from "./fixed";
import type { FlierLookup } from "./fliers";
import { Order, isMovingOrder } from "./orderState";
import type { Point } from "./pathfinding";
import type { Sim, System } from "./tick";
import type { World } from "./world";

function stepToward(from: number, goal: number, speed: number): number {
  return from + Math.max(-speed, Math.min(speed, goal - from));
}

export function flyToward(world: World, id: number, goal: Point, speed: number): void {
  const { store } = world;
  store.x[id] = stepToward(store.x[id], goal.x, speed);
  store.y[id] = stepToward(store.y[id], goal.y, speed);
}

export function flyToDestination(world: World, id: number, speed: number): boolean {
  const { store } = world;
  const goal = { x: fromInt(store.destX[id]), y: fromInt(store.destY[id]) };
  flyToward(world, id, goal, speed);
  return store.x[id] === goal.x && store.y[id] === goal.y;
}

function createFlightSystem(speeds: Int32Array, isFlier: FlierLookup): System {
  return (world) => {
    const { store } = world;
    for (const id of store.alive()) {
      if (!isFlier(store.def[id]) || !isMovingOrder(store.order[id])) continue;
      if (flyToDestination(world, id, speedOfUnit(world, speeds, id))) store.order[id] = Order.Idle;
    }
  };
}

export function installFlight(sim: Sim, speeds: Int32Array, isFlier: FlierLookup): void {
  sim.systems.push(createFlightSystem(speeds, isFlier));
}
