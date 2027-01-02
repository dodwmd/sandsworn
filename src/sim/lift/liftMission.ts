import { isSameEntity, targetRefOf } from "../entityRef";
import { ONE, fromInt, toInt } from "../fixed";
import { flyToDestination, flyToward } from "../flight";
import type { GroundView } from "../fliers";
import { attachCargo, cargoOf, holdCargo, NOT_CARRIED } from "./liftCargo";
import { dropCargo } from "./liftDrop";
import { liftEntryOf, type LiftTable } from "./liftTable";
import { Order } from "../orderState";
import { speedOfUnit } from "../speedLookup";
import type { System } from "../tick";
import type { World } from "../world";

const NO_TARGET = -1;

interface LiftContext extends GroundView {
  readonly table: LiftTable;
  readonly speeds: Int32Array;
}

function isFetchable(world: World, ctx: LiftContext, lifter: number): boolean {
  const { store } = world;
  const ref = targetRefOf(store, lifter);
  return (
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
  world.store.targetGen[lifter] = 0;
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
    speedOfUnit(world, ctx.speeds, lifter),
  );
  if (!isWithinOneTile(world, lifter, target)) return;
  snapToTile(world, lifter, target);
  attachCargo(world, lifter, target);
  endMission(world, lifter);
}

function deliver(world: World, ctx: LiftContext, lifter: number): void {
  if (flyToDestination(world, lifter, speedOfUnit(world, ctx.speeds, lifter))) {
    dropCargo(world, ctx, lifter);
  }
  if (cargoOf(world, lifter).length === 0) endMission(world, lifter);
}

function runMission(world: World, ctx: LiftContext, lifter: number): void {
  const order = world.store.order[lifter];
  if (order === Order.Pickup) fetch(world, ctx, lifter);
  else if (order === Order.Drop) deliver(world, ctx, lifter);
}

export function createLiftSystem(table: LiftTable, speeds: Int32Array, ground: GroundView): System {
  const ctx: LiftContext = { table, speeds, ...ground };
  return (world) => {
    for (const id of world.store.alive()) {
      if (liftEntryOf(table, world.store.def[id]).capacity === 0) continue;
      runMission(world, ctx, id);
      holdCargo(world, id);
    }
  };
}
