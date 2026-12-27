import { ONE, fromInt } from "./fixed";
import type { Footprint } from "./footprints";
import { EntityKind } from "./defs";
import { attachCargo, cargoOf, holdCargo, NOT_CARRIED } from "./liftCargo";
import { dropCargo } from "./liftDrop";
import { liftEntryOf, type LiftTable } from "./liftTable";
import { Order, Stepping } from "./orderState";
import type { Point } from "./pathfinding";
import type { System } from "./tick";
import type { World } from "./world";

const NO_TARGET = -1;

function stepToward(from: number, goal: number, speed: number): number {
  return from + Math.max(-speed, Math.min(speed, goal - from));
}

function flyToward(world: World, id: number, goal: Point, speed: number): void {
  const { store } = world;
  store.x[id] = stepToward(store.x[id], goal.x, speed);
  store.y[id] = stepToward(store.y[id], goal.y, speed);
}

function isFetchable(world: World, lifter: number, target: number): boolean {
  const { store } = world;
  return (
    target !== lifter &&
    store.isAlive(target) &&
    store.kind[target] === EntityKind.unit &&
    store.carriedBy[target] === NOT_CARRIED
  );
}

function isWithinOneTile(world: World, a: number, b: number): boolean {
  const { x, y } = world.store;
  return Math.abs(x[a] - x[b]) <= ONE && Math.abs(y[a] - y[b]) <= ONE;
}

function endMission(world: World, lifter: number): void {
  world.store.order[lifter] = Order.Idle;
  world.store.targetId[lifter] = NO_TARGET;
}

function fetch(world: World, lifter: number, speed: number): void {
  const { store } = world;
  const target = store.targetId[lifter];
  if (!isFetchable(world, lifter, target)) {
    endMission(world, lifter);
    return;
  }
  flyToward(world, lifter, { x: store.x[target], y: store.y[target] }, speed);
  if (!isWithinOneTile(world, lifter, target)) return;
  attachCargo(world, lifter, target);
  endMission(world, lifter);
}

function deliver(
  world: World,
  footprints: readonly Footprint[],
  lifter: number,
  speed: number,
): void {
  const { store } = world;
  const goal = { x: fromInt(store.destX[lifter]), y: fromInt(store.destY[lifter]) };
  flyToward(world, lifter, goal, speed);
  const arrived = store.x[lifter] === goal.x && store.y[lifter] === goal.y;
  if (arrived) dropCargo(world, footprints, lifter);
  if (cargoOf(world, lifter).length === 0) endMission(world, lifter);
}

function runMission(
  world: World,
  footprints: readonly Footprint[],
  lifter: number,
  speed: number,
): void {
  const { store } = world;
  if (store.stepping[lifter] !== Stepping.Idle) return;
  if (store.order[lifter] === Order.Pickup) fetch(world, lifter, speed);
  else if (store.order[lifter] === Order.Drop) deliver(world, footprints, lifter, speed);
}

export function createLiftSystem(
  table: LiftTable,
  speeds: Int32Array,
  footprints: readonly Footprint[],
): System {
  return (world) => {
    for (const id of world.store.alive()) {
      const def = world.store.def[id];
      if (liftEntryOf(table, def).capacity === 0) continue;
      runMission(world, footprints, id, speeds[def]);
      holdCargo(world, id);
    }
  };
}
