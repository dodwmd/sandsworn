import { isSameEntity, targetRefOf } from "./entityRef";
import { ONE, fromInt, toInt } from "./fixed";
import type { Footprint } from "./footprints";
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

interface LiftContext {
  readonly table: LiftTable;
  readonly speeds: Int32Array;
  readonly footprints: readonly Footprint[];
}

function isFetchable(world: World, ctx: LiftContext, lifter: number): boolean {
  const { store } = world;
  const ref = targetRefOf(store, lifter);
  return (
    ref.id !== lifter &&
    isSameEntity(store, ref) &&
    store.owner[ref.id] === store.owner[lifter] &&
    store.carriedBy[ref.id] === NOT_CARRIED &&
    liftEntryOf(ctx.table, store.def[ref.id]).carriable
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

function snapToTile(world: World, id: number, to: number): void {
  const { store } = world;
  store.x[id] = fromInt(toInt(store.x[to]));
  store.y[id] = fromInt(toInt(store.y[to]));
}

function fetch(world: World, ctx: LiftContext, lifter: number): void {
  const { store } = world;
  const target = store.targetId[lifter];
  if (!isFetchable(world, ctx, lifter)) {
    endMission(world, lifter);
    return;
  }
  flyToward(
    world,
    lifter,
    { x: store.x[target], y: store.y[target] },
    ctx.speeds[store.def[lifter]],
  );
  if (!isWithinOneTile(world, lifter, target)) return;
  snapToTile(world, lifter, target);
  attachCargo(world, lifter, target);
  endMission(world, lifter);
}

function deliver(world: World, ctx: LiftContext, lifter: number): void {
  const { store } = world;
  const goal = { x: fromInt(store.destX[lifter]), y: fromInt(store.destY[lifter]) };
  flyToward(world, lifter, goal, ctx.speeds[store.def[lifter]]);
  const arrived = store.x[lifter] === goal.x && store.y[lifter] === goal.y;
  if (arrived) dropCargo(world, ctx.footprints, lifter);
  if (cargoOf(world, lifter).length === 0) endMission(world, lifter);
}

function runMission(world: World, ctx: LiftContext, lifter: number): void {
  const { store } = world;
  if (store.stepping[lifter] !== Stepping.Idle) return;
  if (store.order[lifter] === Order.Pickup) fetch(world, ctx, lifter);
  else if (store.order[lifter] === Order.Drop) deliver(world, ctx, lifter);
}

export function createLiftSystem(
  table: LiftTable,
  speeds: Int32Array,
  footprints: readonly Footprint[],
): System {
  const ctx: LiftContext = { table, speeds, footprints };
  return (world) => {
    for (const id of world.store.alive()) {
      if (liftEntryOf(table, world.store.def[id]).capacity === 0) continue;
      runMission(world, ctx, id);
      holdCargo(world, id);
    }
  };
}
